/**
 * Stable domain errors and user-safe messages, shared by the family actions and
 * the browser. Never put internal error details in these messages.
 */

export const ERROR_MESSAGES = {
  not_authenticated: 'Please sign in to continue.',
  email_not_verified: 'Verify your email address first — open the verification link we emailed you, then try again.',
  family_name_invalid: 'Enter a family name between 1 and 80 characters.',
  already_belongs_to_family: 'This account already belongs to a family.',
  already_belongs_to_other_family: 'This account already belongs to another family on My Family.',
  already_member: 'You are already an active member of this family.',
  already_active_email: 'That email already has active access to this family.',
  invitation_not_found:
    'This invitation is no longer available. Ask an owner or admin to send a new one.',
  invitation_expired: 'This invitation has expired. Ask an owner or admin to resend it.',
  invalid_invitation: 'Check the invitation email, role and expiry and try again.',
  invalid_invitation_id: 'That invitation link is not valid.',
  family_not_found: 'This family is no longer available.',
  forbidden: 'You do not have permission to do that.',
  invalid_role: 'Choose either Admin or Member.',
  target_not_found: 'That family member could not be found.',
  cannot_modify_self: 'You cannot change your own access here.',
  target_not_active: 'That person no longer has active access.',
  cannot_modify_owner: 'The family owner can only be changed through ownership transfer.',
  owner_cannot_switch_family:
    'A family owner cannot join a different family. Transfer ownership of their current family first.',
  admin_cannot_modify_admin: 'Only the owner can change another admin’s access.',
  invalid_status: 'Invalid access status.',
  removed_member_requires_invite: 'A removed member must accept a new invitation to regain access.',
  invalid_action: 'Unknown access-management action.',
  invalid_request: 'A valid family and person are required.',
  cannot_revoke_accepted: 'An accepted invitation cannot be revoked.',
  internal_error: 'Something went wrong on our side. Please try again.',
} as const;

export type AppErrorCode = keyof typeof ERROR_MESSAGES;

export class AppError extends Error {
  readonly status: number;
  readonly code: AppErrorCode;

  constructor(status: number, code: AppErrorCode, message: string = ERROR_MESSAGES[code]) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}
