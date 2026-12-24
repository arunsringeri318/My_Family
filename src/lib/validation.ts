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
  validateEmail,
  validateFamilyName,
  validateInvitationInput,
  validatePassword,
  type InvitationInput,
  type InviteRole,
  type ValidationResult,
} from '../shared/validation';
