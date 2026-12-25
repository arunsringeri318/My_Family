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
export const MEMBER_MEDIUM_TEXT_MAX = 120;
export const MEMBER_SHORT_TEXT_MAX = 60;
export const MEMBER_ID_TEXT_MAX = 30;
export const MEMBER_PHOTO_DATA_URL_MAX = 300000;
export const CUSTOM_FIELD_LABEL_MAX = 40;
export const CUSTOM_FIELD_VALUE_MAX = 200;
export const CUSTOM_FIELDS_MAX = 8;
export const EVENT_TITLE_MAX = 80;
export const EVENT_NOTES_MAX = 500;
export const REMINDER_TITLE_MAX = 80;
export const REMINDER_NOTES_MAX = 500;
export const GROWTH_INFANT_NAME_MAX = 60;
export const GROWTH_NOTES_MAX = 500;
export const GROWTH_WEIGHT_MIN_KG = 0.1;
export const GROWTH_WEIGHT_MAX_KG = 100;
export const GROWTH_HEIGHT_MIN_CM = 10;
export const GROWTH_HEIGHT_MAX_CM = 250;

export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;
export type BloodGroup = (typeof BLOOD_GROUPS)[number];

export const GENDERS = ['female', 'male', 'other', 'prefer_not_to_say'] as const;
export type Gender = (typeof GENDERS)[number];

export const NAKSHATRAS = [
  'Ashwini',
  'Bharani',
  'Krittika',
  'Rohini',
  'Mrigashira',
  'Ardra',
  'Punarvasu',
  'Pushya',
  'Ashlesha',
  'Magha',
  'Purva Phalguni',
  'Uttara Phalguni',
  'Hasta',
  'Chitra',
  'Swati',
  'Vishakha',
  'Anuradha',
  'Jyeshtha',
  'Mula',
  'Purva Ashadha',
  'Uttara Ashadha',
  'Shravana',
  'Dhanishta',
  'Shatabhisha',
  'Purva Bhadrapada',
  'Uttara Bhadrapada',
  'Revati',
] as const;

export const RAASHIS = [
  'Mesha (Aries)',
  'Vrishabha (Taurus)',
  'Mithuna (Gemini)',
  'Karka (Cancer)',
  'Simha (Leo)',
  'Kanya (Virgo)',
  'Tula (Libra)',
  'Vrishchika (Scorpio)',
  'Dhanu (Sagittarius)',
  'Makara (Capricorn)',
  'Kumbha (Aquarius)',
  'Meena (Pisces)',
] as const;

export const RELATIONSHIP_TYPES = [
  'parent',
  'father',
  'mother',
  'son',
  'daughter',
  'spouse',
  'husband',
  'wife',
  'sibling',
  'brother',
  'sister',
  'son_in_law',
  'daughter_in_law',
  'father_in_law',
  'mother_in_law',
  'brother_in_law',
  'sister_in_law',
  'grandparent',
  'grandfather',
  'grandmother',
  'grandson',
  'granddaughter',
  'uncle',
  'aunt',
  'nephew',
  'niece',
  'cousin',
] as const;
export type RelationshipType = (typeof RELATIONSHIP_TYPES)[number];
export type FamilyEventType = 'anniversary' | 'custom';

export interface CustomField {
  label: string;
  value: string;
}

export interface MemberInput {
  fullName: string;
  bloodGroup: BloodGroup | null;
  gender: Gender | null;
  dateOfBirth: string | null;
  anniversaryDate: string | null;
  nakshatra: string | null;
  raashi: string | null;
  qualification: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  location: string | null;
  aadhaar: string | null;
  pan: string | null;
  passportNumber: string | null;
  drivingLicence: string | null;
  voterId: string | null;
  notes: string | null;
  photoDataUrl: string | null;
  customFields: CustomField[];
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

export interface GrowthEntryInput {
  infantName: string;
  date: string;
  weightKg: number | null;
  heightCm: number | null;
  customFields: CustomField[];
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

function optionalCleanText(value: unknown, max: number, label: string): ValidationResult<string | null> {
  const cleaned = cleanText(value, max);
  if (cleaned === 'too-long') return { ok: false, error: `Use ${max} characters or fewer for ${label}.` };
  return { ok: true, value: cleaned };
}

const AADHAAR_PATTERN = /^\d{12}$/;
const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const PASSPORT_PATTERN = /^[A-Z0-9]{6,12}$/;
const DRIVING_LICENCE_PATTERN = /^[A-Z0-9][A-Z0-9 /-]{3,29}$/;
const VOTER_ID_PATTERN = /^[A-Z0-9]{6,20}$/;
const PHOTO_DATA_URL_PATTERN = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;

function parseCustomFields(rawCustom: unknown): ValidationResult<CustomField[]> {
  const customFields: CustomField[] = [];
  if (rawCustom !== undefined && rawCustom !== null) {
    if (!Array.isArray(rawCustom)) return { ok: false, error: 'Custom fields must be a list.' };
    if (rawCustom.length > CUSTOM_FIELDS_MAX) {
      return { ok: false, error: `Add up to ${CUSTOM_FIELDS_MAX} custom fields.` };
    }
    const seenLabels = new Set<string>();
    for (const entry of rawCustom) {
      if (typeof entry !== 'object' || entry === null) {
        return { ok: false, error: 'Each custom field needs a label and a value.' };
      }
      const item = entry as Record<string, unknown>;
      const label = typeof item.label === 'string' ? item.label.trim().replace(/\s+/g, ' ') : '';
      const value = typeof item.value === 'string' ? item.value.trim() : '';
      if (!label && !value) continue;
      if (!label || !value) return { ok: false, error: 'Each custom field needs both a label and a value.' };
      if (label.length > CUSTOM_FIELD_LABEL_MAX) {
        return { ok: false, error: `Use ${CUSTOM_FIELD_LABEL_MAX} characters or fewer for a custom field label.` };
      }
      if (value.length > CUSTOM_FIELD_VALUE_MAX) {
        return { ok: false, error: `Use ${CUSTOM_FIELD_VALUE_MAX} characters or fewer for a custom field value.` };
      }
      const key = label.toLowerCase();
      if (seenLabels.has(key)) return { ok: false, error: `The custom field “${label}” is duplicated.` };
      seenLabels.add(key);
      customFields.push({ label, value });
    }
  }
  return { ok: true, value: customFields };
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

  let anniversaryDate: string | null = null;
  if (typeof record.anniversaryDate === 'string' && record.anniversaryDate.trim() !== '') {
    anniversaryDate = record.anniversaryDate.trim();
    if (!isValidIsoDate(anniversaryDate)) return { ok: false, error: 'Enter a real anniversary date.' };
    if (anniversaryDate > todayIso()) return { ok: false, error: 'Anniversary date cannot be in the future.' };
  } else if (record.anniversaryDate !== undefined && record.anniversaryDate !== null && record.anniversaryDate !== '') {
    return { ok: false, error: 'Enter a real anniversary date.' };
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

  let gender: Gender | null = null;
  if (typeof record.gender === 'string' && record.gender.trim() !== '') {
    const candidate = record.gender.trim().toLowerCase();
    if (!(GENDERS as readonly string[]).includes(candidate)) {
      return { ok: false, error: 'Choose a valid gender option.' };
    }
    gender = candidate as Gender;
  } else if (record.gender !== undefined && record.gender !== null && record.gender !== '') {
    return { ok: false, error: 'Choose a valid gender option.' };
  }

  let nakshatra: string | null = null;
  if (typeof record.nakshatra === 'string' && record.nakshatra.trim() !== '') {
    const candidate = record.nakshatra.trim();
    if (!(NAKSHATRAS as readonly string[]).includes(candidate)) {
      return { ok: false, error: 'Choose a valid Nakshatra from the list.' };
    }
    nakshatra = candidate;
  } else if (record.nakshatra !== undefined && record.nakshatra !== null && record.nakshatra !== '') {
    return { ok: false, error: 'Choose a valid Nakshatra from the list.' };
  }

  let raashi: string | null = null;
  if (typeof record.raashi === 'string' && record.raashi.trim() !== '') {
    const candidate = record.raashi.trim();
    if (!(RAASHIS as readonly string[]).includes(candidate)) {
      return { ok: false, error: 'Choose a valid Raashi from the list.' };
    }
    raashi = candidate;
  } else if (record.raashi !== undefined && record.raashi !== null && record.raashi !== '') {
    return { ok: false, error: 'Choose a valid Raashi from the list.' };
  }

  const qualification = optionalCleanText(record.qualification, MEMBER_MEDIUM_TEXT_MAX, 'qualification');
  if (!qualification.ok) return qualification;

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

  const location = optionalCleanText(record.location, MEMBER_ADDRESS_MAX, 'the Google Maps location');
  if (!location.ok) return location;

  let aadhaar: string | null = null;
  if (typeof record.aadhaar === 'string' && record.aadhaar.trim() !== '') {
    aadhaar = record.aadhaar.trim().replace(/[\s-]+/g, '');
    if (!AADHAAR_PATTERN.test(aadhaar)) return { ok: false, error: 'Enter a 12-digit Aadhaar number.' };
  } else if (record.aadhaar !== undefined && record.aadhaar !== null && record.aadhaar !== '') {
    return { ok: false, error: 'Enter a 12-digit Aadhaar number.' };
  }

  let pan: string | null = null;
  if (typeof record.pan === 'string' && record.pan.trim() !== '') {
    pan = record.pan.trim().replace(/\s+/g, '').toUpperCase();
    if (!PAN_PATTERN.test(pan)) return { ok: false, error: 'Enter a valid PAN like ABCDE1234F.' };
  } else if (record.pan !== undefined && record.pan !== null && record.pan !== '') {
    return { ok: false, error: 'Enter a valid PAN like ABCDE1234F.' };
  }

  let passportNumber: string | null = null;
  if (typeof record.passportNumber === 'string' && record.passportNumber.trim() !== '') {
    passportNumber = record.passportNumber.trim().replace(/\s+/g, '').toUpperCase();
    if (!PASSPORT_PATTERN.test(passportNumber)) {
      return { ok: false, error: 'Enter a valid passport number (6–12 letters or digits).' };
    }
  } else if (record.passportNumber !== undefined && record.passportNumber !== null && record.passportNumber !== '') {
    return { ok: false, error: 'Enter a valid passport number (6–12 letters or digits).' };
  }

  let drivingLicence: string | null = null;
  if (typeof record.drivingLicence === 'string' && record.drivingLicence.trim() !== '') {
    drivingLicence = record.drivingLicence.trim().replace(/\s+/g, ' ').toUpperCase();
    if (!DRIVING_LICENCE_PATTERN.test(drivingLicence)) {
      return { ok: false, error: 'Enter a valid driving licence number (4–30 letters, digits, spaces, / or -).' };
    }
  } else if (record.drivingLicence !== undefined && record.drivingLicence !== null && record.drivingLicence !== '') {
    return { ok: false, error: 'Enter a valid driving licence number (4–30 letters, digits, spaces, / or -).' };
  }

  let voterId: string | null = null;
  if (typeof record.voterId === 'string' && record.voterId.trim() !== '') {
    voterId = record.voterId.trim().replace(/\s+/g, '').toUpperCase();
    if (!VOTER_ID_PATTERN.test(voterId)) return { ok: false, error: 'Enter a valid voter ID (6–20 letters or digits).' };
  } else if (record.voterId !== undefined && record.voterId !== null && record.voterId !== '') {
    return { ok: false, error: 'Enter a valid voter ID (6–20 letters or digits).' };
  }

  let photoDataUrl: string | null = null;
  if (typeof record.photoDataUrl === 'string' && record.photoDataUrl.trim() !== '') {
    photoDataUrl = record.photoDataUrl.trim();
    if (photoDataUrl.length > MEMBER_PHOTO_DATA_URL_MAX) {
      return { ok: false, error: 'That profile photo is too large. Choose a smaller image.' };
    }
    if (!PHOTO_DATA_URL_PATTERN.test(photoDataUrl)) {
      return { ok: false, error: 'Profile photo must be a JPEG, PNG or WebP image.' };
    }
  } else if (record.photoDataUrl !== undefined && record.photoDataUrl !== null && record.photoDataUrl !== '') {
    return { ok: false, error: 'Profile photo must be a JPEG, PNG or WebP image.' };
  }

  const customFieldsResult = parseCustomFields(record.customFields);
  if (!customFieldsResult.ok) return customFieldsResult;
  const customFields = customFieldsResult.value;

  const notes = cleanText(record.notes, MEMBER_NOTES_MAX);
  if (notes === 'too-long') return { ok: false, error: `Use ${MEMBER_NOTES_MAX} characters or fewer for notes.` };

  return {
    ok: true,
    value: {
      fullName,
      bloodGroup,
      gender,
      dateOfBirth,
      anniversaryDate,
      nakshatra,
      raashi,
      qualification: qualification.value,
      phone,
      email,
      address,
      location: location.value,
      aadhaar,
      pan,
      passportNumber,
      drivingLicence,
      voterId,
      notes,
      photoDataUrl,
      customFields,
    },
  };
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
  if (typeof type !== 'string' || !(RELATIONSHIP_TYPES as readonly string[]).includes(type)) {
    return { ok: false, error: 'Choose a valid relationship type.' };
  }
  return { ok: true, value: { fromMemberId, toMemberId, type: type as RelationshipType } };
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


function optionalGrowthMeasurement(
  value: unknown,
  label: 'weight' | 'height',
  min: number,
  max: number,
  unit: string,
): ValidationResult<number | null> {
  if (value === undefined || value === null) return { ok: true, value: null };
  let numeric: number;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return { ok: true, value: null };
    numeric = Number(trimmed);
  } else if (typeof value === 'number') {
    numeric = value;
  } else {
    return { ok: false, error: `Enter a ${label} between ${min} and ${max} ${unit}.` };
  }
  if (!Number.isFinite(numeric) || numeric < min || numeric > max) {
    return { ok: false, error: `Enter a ${label} between ${min} and ${max} ${unit}.` };
  }
  return { ok: true, value: Math.round(numeric * 100) / 100 };
}

export function validateGrowthEntryInput(input: unknown): ValidationResult<GrowthEntryInput> {
  if (typeof input !== 'object' || input === null) {
    return { ok: false, error: 'Invalid growth measurement details.' };
  }
  const record = input as Record<string, unknown>;
  const infantName = typeof record.infantName === 'string' ? record.infantName.trim().replace(/\s+/g, ' ') : '';
  if (!infantName) return { ok: false, error: 'Enter the infant’s name.' };
  if (infantName.length > GROWTH_INFANT_NAME_MAX) {
    return { ok: false, error: `Use ${GROWTH_INFANT_NAME_MAX} characters or fewer for the infant’s name.` };
  }

  const date = typeof record.date === 'string' ? record.date.trim() : '';
  if (!isValidIsoDate(date)) return { ok: false, error: 'Enter a real measurement date.' };

  const weight = optionalGrowthMeasurement(
    record.weightKg,
    'weight',
    GROWTH_WEIGHT_MIN_KG,
    GROWTH_WEIGHT_MAX_KG,
    'kg',
  );
  if (!weight.ok) return weight;
  const height = optionalGrowthMeasurement(
    record.heightCm,
    'height',
    GROWTH_HEIGHT_MIN_CM,
    GROWTH_HEIGHT_MAX_CM,
    'cm',
  );
  if (!height.ok) return height;

  const customFieldsResult = parseCustomFields(record.customFields);
  if (!customFieldsResult.ok) return customFieldsResult;
  const customFields = customFieldsResult.value;

  if (weight.value === null && height.value === null && customFields.length === 0) {
    return { ok: false, error: 'Add a weight, height or at least one custom measurement.' };
  }

  const notes = cleanText(record.notes, GROWTH_NOTES_MAX);
  if (notes === 'too-long') {
    return { ok: false, error: `Use ${GROWTH_NOTES_MAX} characters or fewer for notes.` };
  }

  return {
    ok: true,
    value: {
      infantName,
      date,
      weightKg: weight.value,
      heightCm: height.value,
      customFields,
      notes,
    },
  };
}
