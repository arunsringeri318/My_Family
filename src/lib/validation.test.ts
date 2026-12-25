import { describe, expect, it } from 'vitest';
import {
  isDocumentId,
  normalizeEmail,
  validateEmail,
  validateFamilyName,
  validateInvitationInput,
  validatePassword,
} from './validation';

describe('email validation', () => {
  it('normalizes whitespace and casing', () => {
    expect(normalizeEmail('  Asha.Rao@Example.COM ')).toBe('asha.rao@example.com');
  });

  it('accepts normal addresses and rejects empty or malformed ones', () => {
    expect(validateEmail('asha@example.com')).toBeNull();
    expect(validateEmail('  ASHA@example.co.in ')).toBeNull();
    expect(validateEmail('')).toMatch(/enter an email/i);
    expect(validateEmail('asha@')).toMatch(/valid email/i);
    expect(validateEmail('asha example.com')).toMatch(/valid email/i);
    expect(validateEmail(`${'a'.repeat(250)}@example.com`)).toMatch(/too long/i);
  });
});

describe('password validation', () => {
  it('requires 8–72 characters with a letter and a number', () => {
    expect(validatePassword('Family2026')).toBeNull();
    expect(validatePassword('')).toMatch(/enter a password/i);
    expect(validatePassword('short1')).toMatch(/at least 8/i);
    expect(validatePassword('onlyletters')).toMatch(/letter and one number/i);
    expect(validatePassword('12345678')).toMatch(/letter and one number/i);
    expect(validatePassword(`a1${'x'.repeat(71)}`)).toMatch(/no more than 72/i);
    expect(validatePassword(`a1${'x'.repeat(70)}`)).toBeNull();
  });
});

describe('family name validation', () => {
  it('trims and collapses whitespace', () => {
    expect(validateFamilyName('  Our   Family  ')).toEqual({ ok: true, value: 'Our Family' });
  });

  it('rejects empty and overlong names', () => {
    expect(validateFamilyName('   ')).toEqual({ ok: false, error: 'Enter a family name.' });
    expect(validateFamilyName('a'.repeat(81)).ok).toBe(false);
    expect(validateFamilyName('a'.repeat(80)).ok).toBe(true);
  });
});

describe('invitation input validation', () => {
  it('normalizes the email and defaults expiry to 7 days', () => {
    expect(validateInvitationInput({ email: ' Asha@Example.com ', role: 'member' })).toEqual({
      ok: true,
      value: { email: 'asha@example.com', role: 'member', expiresInDays: 7 },
    });
  });

  it('accepts an admin invite with a custom expiry', () => {
    expect(validateInvitationInput({ email: 'ravi@example.com', role: 'admin', expiresInDays: 14 })).toEqual({
      ok: true,
      value: { email: 'ravi@example.com', role: 'admin', expiresInDays: 14 },
    });
  });

  it('never allows the owner role to be invited', () => {
    expect(validateInvitationInput({ email: 'x@example.com', role: 'owner' }).ok).toBe(false);
  });

  it('rejects bad email, role, expiry and payloads', () => {
    expect(validateInvitationInput(null).ok).toBe(false);
    expect(validateInvitationInput({ email: 'bad', role: 'member' }).ok).toBe(false);
    expect(validateInvitationInput({ email: 'x@example.com', role: 'superadmin' }).ok).toBe(false);
    expect(validateInvitationInput({ email: 'x@example.com', role: 'member', expiresInDays: 0 }).ok).toBe(false);
    expect(validateInvitationInput({ email: 'x@example.com', role: 'member', expiresInDays: 31 }).ok).toBe(false);
    expect(validateInvitationInput({ email: 'x@example.com', role: 'member', expiresInDays: 1.5 }).ok).toBe(false);
  });
});

describe('isDocumentId', () => {
  it('recognizes Firestore document ids and rejects unsafe strings', () => {
    expect(isDocumentId('abc123XYZ_-')).toBe(true);
    expect(isDocumentId('11111111-1111-4111-8111-111111111111')).toBe(true);
    expect(isDocumentId('has/slash')).toBe(false);
    expect(isDocumentId('has space')).toBe(false);
    expect(isDocumentId('a'.repeat(129))).toBe(false);
    expect(isDocumentId('')).toBe(false);
    expect(isDocumentId(null)).toBe(false);
  });
});

describe('family member input validation', () => {
  const emptyMember = {
    fullName: 'Asha Rao',
    bloodGroup: null,
    gender: null,
    dateOfBirth: null,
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
  };

  it('normalizes names, trims optional fields and accepts empty optionals', async () => {
    const { validateMemberInput } = await import('./validation');
    expect(
      validateMemberInput({
        fullName: '  Asha   Rao  ',
        bloodGroup: ' o+ ',
        gender: 'Female',
        dateOfBirth: '1990-05-12',
        anniversaryDate: '2015-11-20',
        nakshatra: 'Rohini',
        raashi: 'Vrishabha (Taurus)',
        qualification: '  B.E.  ',
        phone: ' +91 98765 43210 ',
        email: ' Asha@Example.COM ',
        address: '  Mysuru  ',
        location: '  Jayanagar, Bengaluru  ',
        aadhaar: '1234 5678 9012',
        pan: 'abcde1234f',
        passportNumber: 'm1234567',
        drivingLicence: 'ka01 2020 0012345',
        voterId: 'abc 1234567',
        notes: '  ',
        customFields: [{ label: '  Gotra ', value: ' Kashyapa ' }, { label: ' ', value: ' ' }],
      }),
    ).toEqual({
      ok: true,
      value: {
        ...emptyMember,
        bloodGroup: 'O+',
        gender: 'female',
        dateOfBirth: '1990-05-12',
        anniversaryDate: '2015-11-20',
        nakshatra: 'Rohini',
        raashi: 'Vrishabha (Taurus)',
        qualification: 'B.E.',
        phone: '+91 98765 43210',
        email: 'asha@example.com',
        address: 'Mysuru',
        location: 'Jayanagar, Bengaluru',
        aadhaar: '123456789012',
        pan: 'ABCDE1234F',
        passportNumber: 'M1234567',
        drivingLicence: 'KA01 2020 0012345',
        voterId: 'ABC1234567',
        customFields: [{ label: 'Gotra', value: 'Kashyapa' }],
      },
    });
    expect(validateMemberInput({ fullName: 'Asha Rao' })).toEqual({ ok: true, value: emptyMember });
  });

  it('rejects empty names, impossible or future dates, bad phone/email and overlong text', async () => {
    const { validateMemberInput } = await import('./validation');
    expect(validateMemberInput({ fullName: '   ' }).ok).toBe(false);
    expect(validateMemberInput({ fullName: 'A'.repeat(81) }).ok).toBe(false);
    expect(validateMemberInput({ fullName: 'Asha', dateOfBirth: '1990-02-30' }).ok).toBe(false);
    expect(validateMemberInput({ fullName: 'Asha', dateOfBirth: '2999-01-01' }).ok).toBe(false);
    expect(validateMemberInput({ fullName: 'Asha', anniversaryDate: '2999-01-01' }).ok).toBe(false);
    expect(validateMemberInput({ fullName: 'Asha', phone: 'call-me' }).ok).toBe(false);
    expect(validateMemberInput({ fullName: 'Asha', email: 'not-an-email' }).ok).toBe(false);
    expect(validateMemberInput({ fullName: 'Asha', notes: 'x'.repeat(1001) }).ok).toBe(false);
    expect(validateMemberInput({ fullName: 'Asha', bloodGroup: 'C+' }).ok).toBe(false);
    expect(validateMemberInput({ fullName: 'Asha', bloodGroup: 42 }).ok).toBe(false);
    expect(validateMemberInput(null).ok).toBe(false);
  });

  it('validates gender, astrology, identity documents and photo data', async () => {
    const { validateMemberInput } = await import('./validation');
    expect(validateMemberInput({ fullName: 'Asha', gender: 'unknown' }).ok).toBe(false);
    expect(validateMemberInput({ fullName: 'Asha', nakshatra: 'Not a nakshatra' }).ok).toBe(false);
    expect(validateMemberInput({ fullName: 'Asha', raashi: 'Ophiuchus' }).ok).toBe(false);
    expect(validateMemberInput({ fullName: 'Asha', aadhaar: '12345' }).ok).toBe(false);
    expect(validateMemberInput({ fullName: 'Asha', pan: '12345' }).ok).toBe(false);
    expect(validateMemberInput({ fullName: 'Asha', passportNumber: 'A!' }).ok).toBe(false);
    expect(validateMemberInput({ fullName: 'Asha', drivingLicence: '!' }).ok).toBe(false);
    expect(validateMemberInput({ fullName: 'Asha', voterId: 'X' }).ok).toBe(false);
    expect(validateMemberInput({ fullName: 'Asha', photoDataUrl: 'data:text/html;base64,AAAA' }).ok).toBe(false);
    expect(validateMemberInput({ fullName: 'Asha', photoDataUrl: 'data:image/jpeg;base64,AAAA' }).ok).toBe(true);
  });

  it('validates custom field pairs, duplicates and limits', async () => {
    const { validateMemberInput } = await import('./validation');
    expect(validateMemberInput({ fullName: 'Asha', customFields: [{ label: 'Gotra', value: '' }] }).ok).toBe(false);
    expect(
      validateMemberInput({
        fullName: 'Asha',
        customFields: [
          { label: 'Gotra', value: 'Kashyapa' },
          { label: ' gotra ', value: 'Bharadwaja' },
        ],
      }).ok,
    ).toBe(false);
    const nine = Array.from({ length: 9 }, (_, index) => ({ label: `Field ${index}`, value: 'Value' }));
    expect(validateMemberInput({ fullName: 'Asha', customFields: nine }).ok).toBe(false);
    expect(validateMemberInput({ fullName: 'Asha', customFields: 'not-a-list' }).ok).toBe(false);
  });
});

describe('relationship and event input validation', () => {
  it('validates relationship endpoints and types', async () => {
    const { validateRelationshipInput } = await import('./validation');
    expect(validateRelationshipInput({ fromMemberId: 'p1', toMemberId: 'p2', type: 'parent' })).toEqual({
      ok: true,
      value: { fromMemberId: 'p1', toMemberId: 'p2', type: 'parent' },
    });
    for (const type of ['son', 'daughter', 'son_in_law', 'daughter_in_law', 'brother_in_law', 'granddaughter', 'cousin', 'niece']) {
      expect(validateRelationshipInput({ fromMemberId: 'p1', toMemberId: 'p2', type }).ok).toBe(true);
    }
    expect(validateRelationshipInput({ fromMemberId: 'p1', toMemberId: 'p1', type: 'parent' }).ok).toBe(false);
    expect(validateRelationshipInput({ fromMemberId: 'p1', toMemberId: 'p2', type: 'pet' }).ok).toBe(false);
    expect(validateRelationshipInput({ fromMemberId: 'bad/id', toMemberId: 'p2', type: 'spouse' }).ok).toBe(false);
    expect(validateRelationshipInput(null).ok).toBe(false);
  });

  it('derives recurring for anniversaries and validates event dates', async () => {
    const { validateFamilyEventInput } = await import('./validation');
    expect(
      validateFamilyEventInput({ title: '  Wedding   anniversary ', date: '2015-11-20', type: 'anniversary', notes: ' ' }),
    ).toEqual({
      ok: true,
      value: { title: 'Wedding anniversary', date: '2015-11-20', type: 'anniversary', recurring: true, notes: null },
    });
    expect(validateFamilyEventInput({ title: 'Reunion', date: '2027-01-10', type: 'custom' })).toEqual({
      ok: true,
      value: { title: 'Reunion', date: '2027-01-10', type: 'custom', recurring: false, notes: null },
    });
    expect(validateFamilyEventInput({ title: '', date: '2027-01-10', type: 'custom' }).ok).toBe(false);
    expect(validateFamilyEventInput({ title: 'X', date: '2027-02-29', type: 'custom' }).ok).toBe(false);
    expect(validateFamilyEventInput({ title: 'X', date: '2027-01-10', type: 'birthday' }).ok).toBe(false);
  });
});


describe('reminder input validation', () => {
  it('accepts a reminder with or without a time and normalizes text', async () => {
    const { validateReminderInput } = await import('./validation');
    expect(
      validateReminderInput({ title: '  Grandpa’s   check-up ', date: '2027-01-15', time: '09:30', notes: ' Bring reports ' }),
    ).toEqual({
      ok: true,
      value: { title: 'Grandpa’s check-up', date: '2027-01-15', time: '09:30', notes: 'Bring reports' },
    });
    expect(validateReminderInput({ title: 'Pay bill', date: '2027-01-15', time: '', notes: ' ' })).toEqual({
      ok: true,
      value: { title: 'Pay bill', date: '2027-01-15', time: null, notes: null },
    });
  });

  it('rejects empty titles, impossible dates, bad times and overlong text', async () => {
    const { validateReminderInput } = await import('./validation');
    expect(validateReminderInput({ title: '', date: '2027-01-15' }).ok).toBe(false);
    expect(validateReminderInput({ title: 'X', date: '2027-02-29' }).ok).toBe(false);
    expect(validateReminderInput({ title: 'X', date: '2027-01-15', time: '24:00' }).ok).toBe(false);
    expect(validateReminderInput({ title: 'X', date: '2027-01-15', time: '9am' }).ok).toBe(false);
    expect(validateReminderInput({ title: 'X', date: '2027-01-15', notes: 'x'.repeat(501) }).ok).toBe(false);
    expect(validateReminderInput(null).ok).toBe(false);
  });
});

describe('infant growth entry validation', () => {
  it('normalizes names, parses numeric measurements and custom fields', async () => {
    const { validateGrowthEntryInput } = await import('./validation');
    expect(
      validateGrowthEntryInput({
        infantName: '  Aarav   Rao ',
        date: ' 2026-12-01 ',
        weightKg: ' 4.256 ',
        heightCm: '54.5',
        notes: '  Six-week check-up ',
        customFields: [{ label: ' Head circumference ', value: ' 38 cm ' }],
      }),
    ).toEqual({
      ok: true,
      value: {
        infantName: 'Aarav Rao',
        date: '2026-12-01',
        weightKg: 4.26,
        heightCm: 54.5,
        notes: 'Six-week check-up',
        customFields: [{ label: 'Head circumference', value: '38 cm' }],
      },
    });

    expect(
      validateGrowthEntryInput({
        infantName: 'Diya',
        date: '2026-12-02',
        weightKg: '',
        heightCm: '',
        customFields: [{ label: 'Feeding', value: '90 ml' }],
      }),
    ).toEqual({
      ok: true,
      value: {
        infantName: 'Diya',
        date: '2026-12-02',
        weightKg: null,
        heightCm: null,
        notes: null,
        customFields: [{ label: 'Feeding', value: '90 ml' }],
      },
    });

    expect(
      validateGrowthEntryInput({ infantName: 'Diya', date: '2026-12-02', weightKg: 4.6, heightCm: null }),
    ).toEqual({
      ok: true,
      value: {
        infantName: 'Diya',
        date: '2026-12-02',
        weightKg: 4.6,
        heightCm: null,
        notes: null,
        customFields: [],
      },
    });
  });

  it('rejects missing names, bad dates, out-of-range measurements and empty entries', async () => {
    const { validateGrowthEntryInput } = await import('./validation');
    const base = { infantName: 'Aarav', date: '2026-12-01', weightKg: 4.2, heightCm: 54 };
    expect(validateGrowthEntryInput({ ...base, infantName: '   ' }).ok).toBe(false);
    expect(validateGrowthEntryInput({ ...base, infantName: 'A'.repeat(61) }).ok).toBe(false);
    expect(validateGrowthEntryInput({ ...base, date: '2026-02-30' }).ok).toBe(false);
    expect(validateGrowthEntryInput({ ...base, weightKg: 0 }).ok).toBe(false);
    expect(validateGrowthEntryInput({ ...base, weightKg: 101 }).ok).toBe(false);
    expect(validateGrowthEntryInput({ ...base, weightKg: 'abc' }).ok).toBe(false);
    expect(validateGrowthEntryInput({ ...base, heightCm: 9 }).ok).toBe(false);
    expect(validateGrowthEntryInput({ ...base, heightCm: 251 }).ok).toBe(false);
    expect(validateGrowthEntryInput({ ...base, weightKg: null, heightCm: null }).ok).toBe(false);
    expect(validateGrowthEntryInput({ ...base, notes: 'x'.repeat(501) }).ok).toBe(false);
    expect(
      validateGrowthEntryInput({
        ...base,
        customFields: [
          { label: 'Teeth', value: '2' },
          { label: ' teeth ', value: '3' },
        ],
      }).ok,
    ).toBe(false);
    expect(
      validateGrowthEntryInput({
        ...base,
        customFields: Array.from({ length: 9 }, (_, index) => ({ label: `Field ${index}`, value: 'Value' })),
      }).ok,
    ).toBe(false);
    expect(validateGrowthEntryInput(null).ok).toBe(false);
  });
});
