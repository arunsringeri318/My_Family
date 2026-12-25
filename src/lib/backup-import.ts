import type { Family } from '@/types/domain';
import {
  buildFamilyBackup,
  type BackupSummary,
  type FamilyBackup,
  type FamilyBackupSource,
} from './backup';
import {
  createFamilyEvent,
  createFamilyGrowthEntry,
  createFamilyMember,
  createFamilyRelationship,
  createFamilyReminder,
  loadFamilyEvents,
  loadFamilyGrowthEntries,
  loadFamilyMembers,
  loadFamilyRelationships,
  loadFamilyReminders,
  setFamilyReminderDone,
} from './family-data';

export interface BackupImportProgress {
  completed: number;
  total: number;
}

export interface BackupImportApi {
  createMember: (familyId: string, input: unknown) => Promise<string>;
  createRelationship: (familyId: string, input: unknown) => Promise<string>;
  createEvent: (familyId: string, input: unknown) => Promise<string>;
  createReminder: (familyId: string, input: unknown) => Promise<string>;
  setReminderDone: (familyId: string, reminderId: string, done: boolean) => Promise<void>;
  createGrowthEntry: (familyId: string, input: unknown) => Promise<string>;
}

const DEFAULT_API: BackupImportApi = {
  createMember: createFamilyMember,
  createRelationship: createFamilyRelationship,
  createEvent: createFamilyEvent,
  createReminder: createFamilyReminder,
  setReminderDone: setFamilyReminderDone,
  createGrowthEntry: createFamilyGrowthEntry,
};

/** Thrown when an import stops partway through so the UI can report what was saved. */
export class BackupImportError extends Error {
  readonly completed: number;
  readonly total: number;
  readonly summary: BackupSummary;
  readonly cause: unknown;

  constructor(completed: number, total: number, summary: BackupSummary, cause: unknown) {
    super('The import stopped before every record could be saved.');
    this.name = 'BackupImportError';
    this.completed = completed;
    this.total = total;
    this.summary = { ...summary };
    this.cause = cause;
  }
}

/** Reads every family record and returns a portable backup snapshot. */
export async function exportFamilyBackup(
  family: Pick<Family, 'id' | 'name' | 'adultAgeThreshold'>,
): Promise<FamilyBackup> {
  const [members, relationships, events, reminders, growthEntries] = await Promise.all([
    loadFamilyMembers(family.id),
    loadFamilyRelationships(family.id),
    loadFamilyEvents(family.id),
    loadFamilyReminders(family.id),
    loadFamilyGrowthEntries(family.id),
  ]);
  const source: FamilyBackupSource = { members, relationships, events, reminders, growthEntries };
  return buildFamilyBackup(family, source);
}

/**
 * Adds every record from a validated backup to the family as new documents.
 * Existing records are kept. Relationships are reconnected to the newly
 * created member ids, and reminder completion is restored after creation.
 */
export async function importFamilyBackup(
  familyId: string,
  backup: FamilyBackup,
  onProgress?: (progress: BackupImportProgress) => void,
  api: BackupImportApi = DEFAULT_API,
): Promise<BackupSummary> {
  const summary: BackupSummary = {
    members: 0,
    relationships: 0,
    events: 0,
    reminders: 0,
    growthEntries: 0,
  };
  const total =
    backup.members.length +
    backup.relationships.length +
    backup.events.length +
    backup.reminders.length +
    backup.growthEntries.length;
  let completed = 0;

  const tick = () => {
    completed += 1;
    onProgress?.({ completed, total });
  };

  try {
    const newMemberIds = new Map<string, string>();
    for (const member of backup.members) {
      const { backupId, ...input } = member;
      const createdId = await api.createMember(familyId, input);
      newMemberIds.set(backupId, createdId);
      summary.members += 1;
      tick();
    }

    for (const relationship of backup.relationships) {
      const fromMemberId = newMemberIds.get(relationship.fromMemberId);
      const toMemberId = newMemberIds.get(relationship.toMemberId);
      if (!fromMemberId || !toMemberId) {
        throw new Error('A relationship refers to a profile that could not be imported.');
      }
      await api.createRelationship(familyId, { fromMemberId, toMemberId, type: relationship.type });
      summary.relationships += 1;
      tick();
    }

    for (const event of backup.events) {
      await api.createEvent(familyId, event);
      summary.events += 1;
      tick();
    }

    for (const reminder of backup.reminders) {
      const { done, ...input } = reminder;
      const createdId = await api.createReminder(familyId, input);
      if (done) await api.setReminderDone(familyId, createdId, true);
      summary.reminders += 1;
      tick();
    }

    for (const entry of backup.growthEntries) {
      await api.createGrowthEntry(familyId, entry);
      summary.growthEntries += 1;
      tick();
    }
  } catch (error) {
    throw new BackupImportError(completed, total, summary, error);
  }

  return summary;
}
