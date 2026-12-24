/**
 * Browser-side access to the validation rules shared by the UI and the
 * client-side family actions. The single source of truth lives in
 * src/shared/validation.ts.
 */
export {
  EMAIL_MAX,
  FAMILY_NAME_MAX,
  INVITE_EXPIRY_DAYS_DEFAULT,
  INVITE_EXPIRY_DAYS_MAX,
  INVITE_EXPIRY_DAYS_MIN,
  PASSWORD_MAX,
  PASSWORD_MIN,
  isDocumentId,
  normalizeEmail,
  EVENT_NOTES_MAX,
  EVENT_TITLE_MAX,
  MEMBER_ADDRESS_MAX,
  MEMBER_EMAIL_MAX,
  MEMBER_NAME_MAX,
  MEMBER_NOTES_MAX,
  MEMBER_PHONE_MAX,
  isValidIsoDate,
  validateEmail,
  validateFamilyEventInput,
  validateFamilyName,
  validateInvitationInput,
  validateMemberInput,
  validatePassword,
  validateRelationshipInput,
  type FamilyEventInput,
  type FamilyEventType,
  type InvitationInput,
  type InviteRole,
  type MemberInput,
  type RelationshipInput,
  type RelationshipType,
  type ValidationResult,
} from '../shared/validation';
