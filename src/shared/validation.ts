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

// ---------------------------------------------------------------------------
// Stage 2: family profiles, relationships and calendar events
// ---------------------------------------------------------------------------

export const MEMBER_NAME_MAX = 80;
export const MEMBER_PHONE_MAX = 30;
export const MEMBER_EMAIL_MAX = 120;
export const MEMBER_ADDRESS_MAX = 300;
export const MEMBER_NOTES_MAX = 1000;
export const EVENT_TITLE_MAX = 80;
export const EVENT_NOTES_MAX = 500;
export const REMINDER_TITLE_MAX = 80;
export const REMINDER_NOTES_MAX = 500;

export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;
export type BloodGroup = (typeof BLOOD_GROUPS)[number];

export type RelationshipType = 'parent' | 'spouse' | 'sibling';
export type FamilyEventType = 'anniversary' | 'custom';

export interface MemberInput {
  fullName: string;
  bloodGroup: BloodGroup | null;
  dateOfBirth: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
}

export interface RelationshipInput {
  fromMemberId: string;
  toMemberId: string;
  type: RelationshipType;
}

export interface FamilyEventInput {
  title: string;
  date: string;
  type: FamilyEventType;
  recurring: boolean;
  notes: string | null;
}

export interface ReminderInput {
  title: string;
  date: string;
  time: string | null;
  notes: string | null;
}

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const PHONE_PATTERN = /^[0-9+()\-.\s]{3,30}$/;

function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** True for a real calendar date in YYYY-MM-DD form. */
export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function cleanText(value: unknown, max: number): string | null | 'too-long' {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') return 'too-long';
  const text = value.trim().replace(/[ \t]+/g, ' ');
  if (!text) return null;
  if (text.length > max) return 'too-long';
  return text;
}

export function validateMemberInput(input: unknown): ValidationResult<MemberInput> {
  if (typeof input !== 'object' || input === null) {
    return { ok: false, error: 'Invalid family member details.' };
  }
  const record = input as Record<string, unknown>;

  const fullName = typeof record.fullName === 'string' ? record.fullName.trim().replace(/\s+/g, ' ') : '';
  if (!fullName) return { ok: false, error: 'Enter the person’s full name.' };
  if (fullName.length > MEMBER_NAME_MAX) {
    return { ok: false, error: `Use ${MEMBER_NAME_MAX} characters or fewer for the name.` };
  }

  let dateOfBirth: string | null = null;
  if (typeof record.dateOfBirth === 'string' && record.dateOfBirth.trim() !== '') {
    dateOfBirth = record.dateOfBirth.trim();
    if (!isValidIsoDate(dateOfBirth)) return { ok: false, error: 'Enter a real date of birth.' };
    if (dateOfBirth > todayIso()) return { ok: false, error: 'Date of birth cannot be in the future.' };
  } else if (record.dateOfBirth !== undefined && record.dateOfBirth !== null && record.dateOfBirth !== '') {
    return { ok: false, error: 'Enter a real date of birth.' };
  }

  let bloodGroup: BloodGroup | null = null;
  if (typeof record.bloodGroup === 'string' && record.bloodGroup.trim() !== '') {
    const candidate = record.bloodGroup.trim().toUpperCase();
    if (!(BLOOD_GROUPS as readonly string[]).includes(candidate)) {
      return { ok: false, error: 'Choose a valid blood group.' };
    }
    bloodGroup = candidate as BloodGroup;
  } else if (record.bloodGroup !== undefined && record.bloodGroup !== null && record.bloodGroup !== '') {
    return { ok: false, error: 'Choose a valid blood group.' };
  }

  const phone = cleanText(record.phone, MEMBER_PHONE_MAX);
  if (phone === 'too-long') return { ok: false, error: `Use ${MEMBER_PHONE_MAX} characters or fewer for the phone number.` };
  if (phone !== null && !PHONE_PATTERN.test(phone)) {
    return { ok: false, error: 'Enter a valid phone number using digits, spaces, +, -, ( or ).' };
  }

  let email: string | null = null;
  if (typeof record.email === 'string' && record.email.trim() !== '') {
    email = normalizeEmail(record.email);
    if (email.length > MEMBER_EMAIL_MAX) return { ok: false, error: 'That email address is too long.' };
    const emailError = validateEmail(email);
    if (emailError) return { ok: false, error: emailError };
  } else if (record.email !== undefined && record.email !== null && record.email !== '') {
    return { ok: false, error: 'Enter a valid email address.' };
  }

  const address = cleanText(record.address, MEMBER_ADDRESS_MAX);
  if (address === 'too-long') return { ok: false, error: `Use ${MEMBER_ADDRESS_MAX} characters or fewer for the address.` };

  const notes = cleanText(record.notes, MEMBER_NOTES_MAX);
  if (notes === 'too-long') return { ok: false, error: `Use ${MEMBER_NOTES_MAX} characters or fewer for notes.` };

  return { ok: true, value: { fullName, bloodGroup, dateOfBirth, phone, email, address, notes } };
}

export function validateRelationshipInput(input: unknown): ValidationResult<RelationshipInput> {
  if (typeof input !== 'object' || input === null) {
    return { ok: false, error: 'Invalid relationship.' };
  }
  const record = input as Record<string, unknown>;
  const fromMemberId = record.fromMemberId;
  const toMemberId = record.toMemberId;
  const type = record.type;
  if (!isDocumentId(fromMemberId) || !isDocumentId(toMemberId)) {
    return { ok: false, error: 'Choose two family members.' };
  }
  if (fromMemberId === toMemberId) {
    return { ok: false, error: 'Choose two different people.' };
  }
  if (type !== 'parent' && type !== 'spouse' && type !== 'sibling') {
    return { ok: false, error: 'Choose a valid relationship type.' };
  }
  return { ok: true, value: { fromMemberId, toMemberId, type } };
}

export function validateFamilyEventInput(input: unknown): ValidationResult<FamilyEventInput> {
  if (typeof input !== 'object' || input === null) {
    return { ok: false, error: 'Invalid event details.' };
  }
  const record = input as Record<string, unknown>;
  const title = typeof record.title === 'string' ? record.title.trim().replace(/\s+/g, ' ') : '';
  if (!title) return { ok: false, error: 'Enter an event title.' };
  if (title.length > EVENT_TITLE_MAX) {
    return { ok: false, error: `Use ${EVENT_TITLE_MAX} characters or fewer for the title.` };
  }
  const date = typeof record.date === 'string' ? record.date.trim() : '';
  if (!isValidIsoDate(date)) return { ok: false, error: 'Enter a real event date.' };
  const type = record.type;
  if (type !== 'anniversary' && type !== 'custom') {
    return { ok: false, error: 'Choose anniversary or custom event.' };
  }
  const recurring = type === 'anniversary';
  const notes = cleanText(record.notes, EVENT_NOTES_MAX);
  if (notes === 'too-long') return { ok: false, error: `Use ${EVENT_NOTES_MAX} characters or fewer for notes.` };
  return { ok: true, value: { title, date, type, recurring, notes } };
}


const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function validateReminderInput(input: unknown): ValidationResult<ReminderInput> {
  if (typeof input !== 'object' || input === null) {
    return { ok: false, error: 'Invalid reminder details.' };
  }
  const record = input as Record<string, unknown>;
  const title = typeof record.title === 'string' ? record.title.trim().replace(/\s+/g, ' ') : '';
  if (!title) return { ok: false, error: 'Enter a reminder title.' };
  if (title.length > REMINDER_TITLE_MAX) {
    return { ok: false, error: `Use ${REMINDER_TITLE_MAX} characters or fewer for the reminder title.` };
  }
  const date = typeof record.date === 'string' ? record.date.trim() : '';
  if (!isValidIsoDate(date)) return { ok: false, error: 'Enter a real reminder date.' };

  let time: string | null = null;
  if (typeof record.time === 'string' && record.time.trim() !== '') {
    time = record.time.trim();
    if (!TIME_PATTERN.test(time)) return { ok: false, error: 'Enter a valid time in 24-hour HH:MM format.' };
  } else if (record.time !== undefined && record.time !== null && record.time !== '') {
    return { ok: false, error: 'Enter a valid time in 24-hour HH:MM format.' };
  }

  const notes = cleanText(record.notes, REMINDER_NOTES_MAX);
  if (notes === 'too-long') return { ok: false, error: `Use ${REMINDER_NOTES_MAX} characters or fewer for notes.` };

  return { ok: true, value: { title, date, time, notes } };
}
