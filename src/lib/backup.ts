import type {
  Family,
  FamilyEvent,
  FamilyMember,
  FamilyRelationship,
  FamilyReminder,
  GrowthEntry,
} from '@/types/domain';
import {
  isDocumentId,
  RELATIONSHIP_TYPES,
  validateFamilyEventInput,
  validateGrowthEntryInput,
  validateMemberInput,
  validateRelationshipInput,
  validateReminderInput,
  type FamilyEventInput,
  type GrowthEntryInput,
  type MemberInput,
  type RelationshipType,
  type ReminderInput,
  type ValidationResult,
} from '@/shared/validation';

export const BACKUP_FORMAT = 'my-family-backup';
export const BACKUP_VERSION = 1;

export interface BackupMember extends MemberInput {
  /** Original Firestore document id, used only to reconnect relationships on import. */
  backupId: string;
}

export interface BackupRelationship {
  fromMemberId: string;
  toMemberId: string;
  type: RelationshipType;
}

export interface BackupReminder extends ReminderInput {
  done: boolean;
}

export interface FamilyBackup {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  family: {
    name: string;
    adultAgeThreshold: number;
  };
  members: BackupMember[];
  relationships: BackupRelationship[];
  events: FamilyEventInput[];
  reminders: BackupReminder[];
  growthEntries: GrowthEntryInput[];
}

export interface FamilyBackupSource {
  members: readonly FamilyMember[];
  relationships: readonly FamilyRelationship[];
  events: readonly FamilyEvent[];
  reminders: readonly FamilyReminder[];
  growthEntries: readonly GrowthEntry[];
}

export interface BackupSummary {
  members: number;
  relationships: number;
  events: number;
  reminders: number;
  growthEntries: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function memberInput(member: FamilyMember): MemberInput {
  return {
    fullName: member.fullName,
    bloodGroup: member.bloodGroup,
    gender: member.gender,
    dateOfBirth: member.dateOfBirth,
    anniversaryDate: member.anniversaryDate,
    nakshatra: member.nakshatra,
    raashi: member.raashi,
    qualification: member.qualification,
    phone: member.phone,
    email: member.email,
    address: member.address,
    location: member.location,
    aadhaar: member.aadhaar,
    pan: member.pan,
    passportNumber: member.passportNumber,
    drivingLicence: member.drivingLicence,
    voterId: member.voterId,
    notes: member.notes,
    photoDataUrl: member.photoDataUrl,
    customFields: member.customFields.map((field) => ({ label: field.label, value: field.value })),
  };
}

function eventInput(event: FamilyEvent): FamilyEventInput {
  return {
    title: event.title,
    date: event.date,
    type: event.type,
    recurring: event.recurring,
    notes: event.notes,
  };
}

function reminderInput(reminder: FamilyReminder): ReminderInput {
  return {
    title: reminder.title,
    date: reminder.date,
    time: reminder.time,
    notes: reminder.notes,
  };
}

function growthInput(entry: GrowthEntry): GrowthEntryInput {
  return {
    infantName: entry.infantName,
    date: entry.date,
    weightKg: entry.weightKg,
    heightCm: entry.heightCm,
    customFields: entry.customFields.map((field) => ({ label: field.label, value: field.value })),
    notes: entry.notes,
  };
}

/**
 * Builds a portable, audit-field-free snapshot of one family's records. Only
 * member document ids are kept (as `backupId`) so relationships can be mapped
 * to the new documents created during import.
 */
export function buildFamilyBackup(
  family: Pick<Family, 'name' | 'adultAgeThreshold'>,
  source: FamilyBackupSource,
  now: Date = new Date(),
): FamilyBackup {
  const members: BackupMember[] = source.members.map((member) => ({
    backupId: member.id,
    ...memberInput(member),
  }));
  const memberIds = new Set(members.map((member) => member.backupId));

  const relationships: BackupRelationship[] = source.relationships
    .filter(
      (relationship) =>
        memberIds.has(relationship.fromMemberId) &&
        memberIds.has(relationship.toMemberId) &&
        (RELATIONSHIP_TYPES as readonly string[]).includes(relationship.type),
    )
    .map((relationship) => ({
      fromMemberId: relationship.fromMemberId,
      toMemberId: relationship.toMemberId,
      type: relationship.type,
    }));

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    family: {
      name: family.name,
      adultAgeThreshold: family.adultAgeThreshold,
    },
    members,
    relationships,
    events: source.events.map(eventInput),
    reminders: source.reminders.map((reminder) => ({ ...reminderInput(reminder), done: reminder.done })),
    growthEntries: source.growthEntries.map(growthInput),
  };
}

export function summarizeBackup(backup: FamilyBackup): BackupSummary {
  return {
    members: backup.members.length,
    relationships: backup.relationships.length,
    events: backup.events.length,
    reminders: backup.reminders.length,
    growthEntries: backup.growthEntries.length,
  };
}

export function backupRecordCount(summary: BackupSummary): number {
  return (
    summary.members +
    summary.relationships +
    summary.events +
    summary.reminders +
    summary.growthEntries
  );
}

/** Lowercase, single-spaced file name such as `my-family-rao-family-2026-12-25.json`. */
export function backupFileName(familyName: string, now: Date = new Date()): string {
  const slug =
    familyName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'family';
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `my-family-${slug}-${now.getFullYear()}-${month}-${day}.json`;
}

function fail(message: string): ValidationResult<never> {
  return { ok: false, error: message };
}

function validateArray(
  raw: Record<string, unknown>,
  key: 'members' | 'relationships' | 'events' | 'reminders' | 'growthEntries',
  label: string,
): ValidationResult<unknown[]> {
  const value = raw[key];
  if (!Array.isArray(value)) {
    return fail(`The backup file is incomplete: the ${label} list is missing or not a list.`);
  }
  return { ok: true, value };
}

/**
 * Validates an imported backup file before any Firestore write happens. Every
 * record is checked with the same validators used by the live forms, and
 * relationships must point at members that exist in the same file.
 */
export function parseFamilyBackup(raw: unknown): ValidationResult<FamilyBackup> {
  if (!isRecord(raw)) return fail('This file does not contain a My Family backup.');
  if (raw.format !== BACKUP_FORMAT) {
    return fail('This file is not a My Family backup. Choose a JSON file exported from My Family.');
  }
  if (raw.version !== BACKUP_VERSION) {
    return fail(
      'This backup was created by a different version of My Family. Update the app and try again.',
    );
  }

  const rawMembers = validateArray(raw, 'members', 'profiles');
  if (!rawMembers.ok) return rawMembers;
  const rawRelationships = validateArray(raw, 'relationships', 'relationships');
  if (!rawRelationships.ok) return rawRelationships;
  const rawEvents = validateArray(raw, 'events', 'events');
  if (!rawEvents.ok) return rawEvents;
  const rawReminders = validateArray(raw, 'reminders', 'reminders');
  if (!rawReminders.ok) return rawReminders;
  const rawGrowth = validateArray(raw, 'growthEntries', 'growth measurements');
  if (!rawGrowth.ok) return rawGrowth;

  const members: BackupMember[] = [];
  const memberIds = new Set<string>();
  for (const [index, item] of rawMembers.value.entries()) {
    if (!isRecord(item)) return fail(`Profile ${index + 1} in the backup is not valid.`);
    const backupId = item.backupId;
    if (!isDocumentId(backupId)) {
      return fail(`Profile ${index + 1} in the backup is missing its reference id.`);
    }
    if (memberIds.has(backupId)) {
      return fail(`Profile ${index + 1} in the backup has a duplicate reference id.`);
    }
    const parsed = validateMemberInput(item);
    if (!parsed.ok) return fail(`Profile ${index + 1}: ${parsed.error}`);
    memberIds.add(backupId);
    members.push({ backupId, ...parsed.value });
  }

  const relationships: BackupRelationship[] = [];
  for (const [index, item] of rawRelationships.value.entries()) {
    if (!isRecord(item)) return fail(`Relationship ${index + 1} in the backup is not valid.`);
    const parsed = validateRelationshipInput(item);
    if (!parsed.ok) return fail(`Relationship ${index + 1}: ${parsed.error}`);
    if (!memberIds.has(parsed.value.fromMemberId) || !memberIds.has(parsed.value.toMemberId)) {
      return fail(
        `Relationship ${index + 1} in the backup refers to a family member that is not included in the file.`,
      );
    }
    relationships.push(parsed.value);
  }

  const events: FamilyEventInput[] = [];
  for (const [index, item] of rawEvents.value.entries()) {
    const parsed = validateFamilyEventInput(item);
    if (!parsed.ok) return fail(`Event ${index + 1}: ${parsed.error}`);
    events.push(parsed.value);
  }

  const reminders: BackupReminder[] = [];
  for (const [index, item] of rawReminders.value.entries()) {
    if (!isRecord(item)) return fail(`Reminder ${index + 1} in the backup is not valid.`);
    if (item.done !== undefined && typeof item.done !== 'boolean') {
      return fail(`Reminder ${index + 1}: the completed flag must be true or false.`);
    }
    const parsed = validateReminderInput(item);
    if (!parsed.ok) return fail(`Reminder ${index + 1}: ${parsed.error}`);
    reminders.push({ ...parsed.value, done: item.done === true });
  }

  const growthEntries: GrowthEntryInput[] = [];
  for (const [index, item] of rawGrowth.value.entries()) {
    const parsed = validateGrowthEntryInput(item);
    if (!parsed.ok) return fail(`Growth measurement ${index + 1}: ${parsed.error}`);
    growthEntries.push(parsed.value);
  }

  const rawFamily = isRecord(raw.family) ? raw.family : {};
  return {
    ok: true,
    value: {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '',
      family: {
        name: typeof rawFamily.name === 'string' ? rawFamily.name : '',
        adultAgeThreshold:
          typeof rawFamily.adultAgeThreshold === 'number' ? rawFamily.adultAgeThreshold : 18,
      },
      members,
      relationships,
      events,
      reminders,
      growthEntries,
    },
  };
}
