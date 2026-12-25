import { describe, expect, it } from 'vitest';
import { buildMonthCalendar, buildUpcoming, pastCustomEvents } from './calendar';
import type { FamilyEvent, FamilyMember } from '@/types/domain';

function member(id: string, fullName: string, dateOfBirth: string | null): FamilyMember {
  return {
    id,
    fullName,
    bloodGroup: null,
    gender: null,
    dateOfBirth,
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
    createdAt: null,
    updatedAt: null,
  };
}

function event(id: string, title: string, date: string, type: 'anniversary' | 'custom'): FamilyEvent {
  return {
    id,
    title,
    date,
    type,
    recurring: type === 'anniversary',
    notes: null,
    createdBy: 'u1',
    updatedBy: 'u1',
    createdAt: null,
    updatedAt: null,
  };
}

describe('calendar upcoming dates', () => {
  const today = new Date(2026, 11, 24); // 24 Dec 2026

  it('rolls birthdays and anniversaries to their next occurrence and sorts by date', () => {
    const members = [
      member('m1', 'Asha', '1990-12-24'),
      member('m2', 'Ravi', '1985-01-05'),
      member('m3', 'No Birthday', null),
    ];
    const events = [event('e1', 'Anniversary', '2015-12-31', 'anniversary'), event('e2', 'Reunion', '2027-02-01', 'custom')];
    const upcoming = buildUpcoming(members, events, today);
    expect(upcoming.map((item) => `${item.kind}:${item.title}:${item.nextDate}`)).toEqual([
      'birthday:Asha:2026-12-24',
      'anniversary:Anniversary:2026-12-31',
      'birthday:Ravi:2027-01-05',
      'custom:Reunion:2027-02-01',
    ]);
    expect(upcoming[0]?.years).toBe(36);
    expect(upcoming[1]?.years).toBe(11);
    expect(upcoming[2]?.years).toBe(42);
    expect(upcoming[3]?.years).toBeNull();
  });

  it('includes member anniversary dates as yearly upcoming anniversaries', () => {
    const withAnniversary = { ...member('m1', 'Asha', '1990-12-24'), anniversaryDate: '2015-12-31' };
    const upcoming = buildUpcoming([withAnniversary], [], today);
    expect(upcoming.map((item) => `${item.kind}:${item.nextDate}:${item.years}`)).toEqual([
      'birthday:2026-12-24:36',
      'anniversary:2026-12-31:11',
    ]);
  });

  it('drops past one-time events from upcoming but lists them separately', () => {
    const events = [event('e1', 'Old event', '2026-12-23', 'custom'), event('e2', 'Today event', '2026-12-24', 'custom')];
    const upcoming = buildUpcoming([], events, today);
    expect(upcoming.map((item) => item.title)).toEqual(['Today event']);
    expect(pastCustomEvents(events, today).map((item) => item.title)).toEqual(['Old event']);
  });

  it('keeps 29 February birthdays on 28 February in non-leap years', () => {
    const leap = { ...member('m1', 'Leap Baby', '2000-02-29') };
    const upcoming = buildUpcoming([leap], [], new Date(2027, 1, 28));
    expect(upcoming[0]?.nextDate).toBe('2027-02-28');
    expect(upcoming[0]?.years).toBe(27);
  });
});

describe('calendar month grid', () => {
  const today = new Date(2026, 11, 24); // 24 Dec 2026
  const asha = { ...member('m1', 'Asha', '1990-12-24'), anniversaryDate: '2015-12-31' };
  const events = [
    event('e1', 'Wedding day', '2015-12-31', 'anniversary'),
    event('e2', 'December gathering', '2026-12-24', 'custom'),
    event('e3', 'Next year gathering', '2027-12-24', 'custom'),
    event('e4', 'January trip', '2027-01-10', 'custom'),
  ];

  it('builds a full week grid and places every date kind on the right day', () => {
    const dec2026 = buildMonthCalendar([asha], events, 2026, 11, today);
    // 1 Dec 2026 is a Tuesday, so 2 leading days + 31 days = 33 cells -> 5 weeks.
    expect(dec2026.days).toHaveLength(35);
    expect(dec2026.days[0]?.date).toBe('2026-11-29');
    expect(dec2026.days[34]?.date).toBe('2027-01-02');
    expect(dec2026.totalItems).toBe(4);
    expect(dec2026.days.find((day) => day.date === '2026-12-24')?.isToday).toBe(true);

    const christmasEve = dec2026.days.find((day) => day.date === '2026-12-24');
    expect(christmasEve?.items.map((item) => `${item.kind}:${item.title}`)).toEqual([
      'birthday:Asha',
      'custom:December gathering',
    ]);
    const newYearsEve = dec2026.days.find((day) => day.date === '2026-12-31');
    expect(newYearsEve?.items.map((item) => `${item.kind}:${item.years}`)).toEqual([
      'anniversary:11',
      'anniversary:11',
    ]);
    // The trailing cells belong to January but are still selectable.
    expect(dec2026.days.find((day) => day.date === '2027-01-02')).toMatchObject({ inMonth: false, items: [] });

    const jan2027 = buildMonthCalendar([asha], events, 2027, 0, today);
    // 1 Jan 2027 is a Friday, so the grid starts on 27 Dec 2026.
    expect(jan2027.days[0]?.date).toBe('2026-12-27');
    expect(jan2027.days[0]?.inMonth).toBe(false);
    expect(jan2027.days.find((day) => day.date === '2027-01-10')?.items.map((item) => item.title)).toEqual([
      'January trip',
    ]);
    expect(jan2027.days.find((day) => day.date === '2027-01-10')?.inMonth).toBe(true);
  });

  it('repeats yearly dates in later years but keeps one-time events in their own year', () => {
    const dec2027 = buildMonthCalendar([asha], events, 2027, 11, today);
    expect(dec2027.totalItems).toBe(4);
    const christmasEve = dec2027.days.find((day) => day.date === '2027-12-24');
    expect(christmasEve?.items.map((item) => `${item.title}:${item.years}`)).toEqual([
      'Asha:37',
      'Next year gathering:null',
    ]);
    const newYearsEve = dec2027.days.find((day) => day.date === '2027-12-31');
    expect(newYearsEve?.items).toHaveLength(2);
  });
});
