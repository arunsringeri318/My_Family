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
