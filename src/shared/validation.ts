/**
 * Validation shared by the UI forms and the client-side family actions.
 * Keep this module free of runtime-specific APIs (no DOM, no Node imports).
 */

export const FAMILY_NAME_MAX = 80;
export const EMAIL_MAX = 254;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 72;
export const INVITE_EXPIRY_DAYS_MIN = 1;
export const INVITE_EXPIRY_DAYS_MAX = 30;
export const INVITE_EXPIRY_DAYS_DEFAULT = 7;

export type InviteRole = 'admin' | 'member';

export interface InvitationInput {
  email: string;
  role: InviteRole;
  expiresInDays: number;
}

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DOCUMENT_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

/** Firestore document IDs used by this app: letters, digits, underscore, hyphen. */
export function isDocumentId(value: unknown): value is string {
  return typeof value === 'string' && DOCUMENT_ID_PATTERN.test(value);
}

export function validateEmail(value: string): string | null {
  const email = normalizeEmail(value);
  if (!email) return 'Enter an email address.';
  if (email.length > EMAIL_MAX) return 'That email address is too long.';
  if (!EMAIL_PATTERN.test(email)) return 'Enter a valid email address.';
  return null;
}

export function validatePassword(value: string): string | null {
  if (!value) return 'Enter a password.';
  if (value.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (value.length > PASSWORD_MAX) return `Use no more than ${PASSWORD_MAX} characters.`;
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) {
    return 'Include at least one letter and one number.';
  }
  return null;
}

export function validateFamilyName(value: string): ValidationResult<string> {
  const name = value.trim().replace(/\s+/g, ' ');
  if (!name) return { ok: false, error: 'Enter a family name.' };
  if (name.length > FAMILY_NAME_MAX) {
    return { ok: false, error: `Use ${FAMILY_NAME_MAX} characters or fewer.` };
  }
  return { ok: true, value: name };
}

export function validateInvitationInput(input: unknown): ValidationResult<InvitationInput> {
  if (typeof input !== 'object' || input === null) {
    return { ok: false, error: 'Invalid invitation request.' };
  }
  const record = input as Record<string, unknown>;

  const email = typeof record.email === 'string' ? normalizeEmail(record.email) : '';
  const emailError = validateEmail(email);
  if (emailError) return { ok: false, error: emailError };

  const role = record.role;
  if (role !== 'admin' && role !== 'member') {
    return { ok: false, error: 'Choose either Admin or Member.' };
  }

  const requestedDays = record.expiresInDays;
  const expiresInDays =
    requestedDays === undefined || requestedDays === null ? INVITE_EXPIRY_DAYS_DEFAULT : Number(requestedDays);

  if (
    !Number.isInteger(expiresInDays) ||
    expiresInDays < INVITE_EXPIRY_DAYS_MIN ||
    expiresInDays > INVITE_EXPIRY_DAYS_MAX
  ) {
    return {
      ok: false,
      error: `Invitations must expire in ${INVITE_EXPIRY_DAYS_MIN}–${INVITE_EXPIRY_DAYS_MAX} days.`,
    };
  }

  return { ok: true, value: { email, role, expiresInDays } };
}
