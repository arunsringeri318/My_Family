import { describe, expect, it, vi } from 'vitest';
import type {
  FamilyEvent,
  FamilyMember,
  FamilyRelationship,
  FamilyReminder,
  GrowthEntry,
} from '@/types/domain';
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  backupFileName,
  backupRecordCount,
  buildFamilyBackup,
  parseFamilyBackup,
  summarizeBackup,
  type FamilyBackup,
} from './backup';
import {
  BackupImportError,
  importFamilyBackup,
  type BackupImportApi,
  type BackupImportProgress,
} from './backup-import';

function member(id: string, overrides: Partial<FamilyMember> = {}): FamilyMember {
  return {
    id,
    fullName: 'Asha Rao',
    bloodGroup: 'O+',
    gender: 'female',
    dateOfBirth: '1990-05-12',
    anniversaryDate: null,
    nakshatra: null,
    raashi: null,
    qualification: null,
    phone: null,
    email: null,
    address: null,
    location: null,
    aadhaar: null,
    pan: null,
    passportNumber: null,
    drivingLicence: null,
    voterId: null,
    notes: null,
    photoDataUrl: null,
    customFields: [],
    createdBy: 'u1',
    updatedBy: 'u1',
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
    ...overrides,
  };
}

function makeBackup(): FamilyBackup {
  const members = [
    member('member-1', {
      fullName: 'Asha Rao',
      photoDataUrl: 'data:image/jpeg;base64,AAAA',
      customFields: [{ label: 'Gotra', value: 'Kashyapa' }],
    }),
    member('member-2', {
      fullName: 'Ravi Rao',
      gender: 'male',
      bloodGroup: null,
      dateOfBirth: '2018-08-20',
      anniversaryDate: '2026-01-05',
      email: 'ravi@example.test',
    }),
  ];
  const relationships: FamilyRelationship[] = [
    { id: 'r1', fromMemberId: 'member-1', toMemberId: 'member-2', type: 'parent', createdBy: 'u1', createdAt: null },
    // Dropped because it points at a profile that is not part of the backup.
    { id: 'r2', fromMemberId: 'member-1', toMemberId: 'missing', type: 'parent', createdBy: 'u1', createdAt: null },
  ];
  const events: FamilyEvent[] = [
    {
      id: 'e1',
      title: 'Wedding anniversary',
      date: '2015-11-20',
      type: 'anniversary',
      recurring: true,
      notes: null,
      createdBy: 'u1',
      updatedBy: 'u1',
      createdAt: null,
      updatedAt: null,
    },
  ];
  const reminders: FamilyReminder[] = [
    {
      id: 'rem1',
      title: 'Vaccination',
      date: '2027-01-15',
      time: '09:30',
      notes: 'Bring the vaccination card',
      done: true,
      createdBy: 'u1',
      updatedBy: 'u1',
      createdAt: null,
      updatedAt: null,
    },
  ];
  const growthEntries: GrowthEntry[] = [
    {
      id: 'g1',
      infantName: 'Ravi Rao',
      date: '2026-12-01',
      weightKg: 4.25,
      heightCm: 54.5,
      customFields: [{ label: 'Head circumference', value: '38 cm' }],
      notes: null,
      createdBy: 'u1',
      updatedBy: 'u1',
      createdAt: null,
      updatedAt: null,
    },
  ];
  return buildFamilyBackup(
    { name: 'Rao Family', adultAgeThreshold: 18 },
    { members, relationships, events, reminders, growthEntries },
    new Date('2026-12-25T10:00:00.000Z'),
  );
}

const summariesSeed: FamilyBackup = makeBackup();

describe('family backup build and parse', () => {
  it('builds a portable snapshot with counts and remapped relationship references', () => {
    expect(summariesSeed.format).toBe(BACKUP_FORMAT);
    expect(summariesSeed.version).toBe(BACKUP_VERSION);
    expect(summariesSeed.exportedAt).toBe('2026-12-25T10:00:00.000Z');
    expect(summariesSeed.family).toEqual({ name: 'Rao Family', adultAgeThreshold: 18 });
    expect(summariesSeed.members.map((item) => item.backupId)).toEqual(['member-1', 'member-2']);
    expect(summariesSeed.relationships).toEqual([
      { fromMemberId: 'member-1', toMemberId: 'member-2', type: 'parent' },
    ]);
    expect(summariesSeed.members[0]?.photoDataUrl).toBe('data:image/jpeg;base64,AAAA');
    expect(summariesSeed.reminders[0]?.done).toBe(true);
    expect(summarizeBackup(summariesSeed)).toEqual({
      members: 2,
      relationships: 1,
      events: 1,
      reminders: 1,
      growthEntries: 1,
    });
    expect(backupRecordCount(summarizeBackup(summariesSeed))).toBe(6);
    // Audit fields are not part of the portable backup.
    expect(summariesSeed.members[0]).not.toHaveProperty('createdBy');
    expect(summariesSeed.reminders[0]).not.toHaveProperty('createdAt');
  });

  it('round-trips an exported backup through JSON and parseFamilyBackup', () => {
    const parsed = parseFamilyBackup(JSON.parse(JSON.stringify(summariesSeed)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value).toEqual(summariesSeed);
  });

  it('rejects files that are not My Family backups or use a different version', () => {
    expect(parseFamilyBackup(null)).toMatchObject({ ok: false });
    expect(parseFamilyBackup({ format: 'something-else', version: 1 })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/not a My Family backup/i),
    });
    expect(parseFamilyBackup({ ...summariesSeed, version: 99 })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/different version/i),
    });
    expect(parseFamilyBackup({ ...summariesSeed, members: 'nope' })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/profiles/i),
    });
  });

  it('reports the first invalid record with a helpful message', () => {
    const badMember = JSON.parse(JSON.stringify(summariesSeed)) as FamilyBackup;
    badMember.members[1]!.fullName = '   ';
    const memberResult = parseFamilyBackup(badMember);
    expect(memberResult).toMatchObject({ ok: false });
    if (!memberResult.ok) expect(memberResult.error).toMatch(/Profile 2/i);

    const badRelationship = JSON.parse(JSON.stringify(summariesSeed)) as FamilyBackup;
    badRelationship.relationships[0]!.toMemberId = 'missing';
    const relationshipResult = parseFamilyBackup(badRelationship);
    expect(relationshipResult).toMatchObject({ ok: false });
    if (!relationshipResult.ok) expect(relationshipResult.error).toMatch(/Relationship 1/i);

    const badGrowth = JSON.parse(JSON.stringify(summariesSeed)) as FamilyBackup;
    badGrowth.growthEntries[0] = {
      ...badGrowth.growthEntries[0]!,
      weightKg: null,
      heightCm: null,
      customFields: [],
    };
    const growthResult = parseFamilyBackup(badGrowth);
    expect(growthResult).toMatchObject({ ok: false });
    if (!growthResult.ok) expect(growthResult.error).toMatch(/Growth measurement 1/i);
  });

  it('creates a safe dated file name', () => {
    expect(backupFileName('  Rao Family! ', new Date(2026, 11, 5))).toBe('my-family-rao-family-2026-12-05.json');
    expect(backupFileName('***', new Date(2026, 0, 9))).toBe('my-family-family-2026-01-09.json');
  });
});

function fakeApi(): {
  api: BackupImportApi;
  calls: {
    members: unknown[];
    relationships: unknown[];
    events: unknown[];
    reminders: unknown[];
    done: Array<[string, boolean]>;
    growth: unknown[];
  };
} {
  const calls = {
    members: [] as unknown[],
    relationships: [] as unknown[],
    events: [] as unknown[],
    reminders: [] as unknown[],
    done: [] as Array<[string, boolean]>,
    growth: [] as unknown[],
  };
  let sequence = 0;
  const api: BackupImportApi = {
    createMember: vi.fn(async (_familyId: string, input: unknown) => {
      calls.members.push(input);
      sequence += 1;
      return `new-member-${sequence}`;
    }),
    createRelationship: vi.fn(async (_familyId: string, input: unknown) => {
      calls.relationships.push(input);
      sequence += 1;
      return `new-relationship-${sequence}`;
    }),
    createEvent: vi.fn(async (_familyId: string, input: unknown) => {
      calls.events.push(input);
      sequence += 1;
      return `new-event-${sequence}`;
    }),
    createReminder: vi.fn(async (_familyId: string, input: unknown) => {
      calls.reminders.push(input);
      sequence += 1;
      return `new-reminder-${sequence}`;
    }),
    setReminderDone: vi.fn(async (_familyId: string, reminderId: string, done: boolean) => {
      calls.done.push([reminderId, done]);
    }),
    createGrowthEntry: vi.fn(async (_familyId: string, input: unknown) => {
      calls.growth.push(input);
      sequence += 1;
      return `new-growth-${sequence}`;
    }),
  };
  return { api, calls };
}

describe('importFamilyBackup', () => {
  it('adds every record, reconnects relationships and restores completed reminders', async () => {
    const backup = makeBackup();
    const { api, calls } = fakeApi();
    const progress: BackupImportProgress[] = [];

    const summary = await importFamilyBackup('family-1', backup, (event) => progress.push(event), api);

    expect(summary).toEqual({ members: 2, relationships: 1, events: 1, reminders: 1, growthEntries: 1 });
    expect(calls.members).toHaveLength(2);
    expect(calls.relationships).toEqual([
      { fromMemberId: 'new-member-1', toMemberId: 'new-member-2', type: 'parent' },
    ]);
    expect(calls.reminders).toEqual([
      { title: 'Vaccination', date: '2027-01-15', time: '09:30', notes: 'Bring the vaccination card' },
    ]);
    expect(calls.done).toEqual([['new-reminder-5', true]]);
    expect(calls.growth).toHaveLength(1);
    expect(progress).toEqual([
      { completed: 1, total: 6 },
      { completed: 2, total: 6 },
      { completed: 3, total: 6 },
      { completed: 4, total: 6 },
      { completed: 5, total: 6 },
      { completed: 6, total: 6 },
    ]);
  });

  it('does not mark incomplete reminders as done', async () => {
    const backup = makeBackup();
    backup.reminders = [{ ...backup.reminders[0]!, done: false }];
    const { api, calls } = fakeApi();

    await importFamilyBackup('family-1', backup, undefined, api);

    expect(calls.done).toEqual([]);
  });

  it('stops and reports how many records were saved before a write fails', async () => {
    const backup = makeBackup();
    backup.events = [backup.events[0]!, { ...backup.events[0]!, title: 'Second event' }];
    const { api } = fakeApi();
    const createEvent = api.createEvent;
    let eventAttempts = 0;
    api.createEvent = async (familyId, input) => {
      eventAttempts += 1;
      if (eventAttempts === 2) throw new Error('offline');
      return createEvent(familyId, input);
    };

    const caught = await importFamilyBackup('family-1', backup, undefined, api).catch((error) => error);
    expect(caught).toBeInstanceOf(BackupImportError);
    const importError = caught as BackupImportError;
    expect(importError.completed).toBe(4);
    expect(importError.total).toBe(7);
    expect(importError.summary).toEqual({
      members: 2,
      relationships: 1,
      events: 1,
      reminders: 0,
      growthEntries: 0,
    });
    expect(importError.cause).toBeInstanceOf(Error);
  });
});
