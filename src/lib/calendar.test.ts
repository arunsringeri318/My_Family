import { describe, expect, it } from 'vitest';
import { buildUpcoming, pastCustomEvents } from './calendar';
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
});
