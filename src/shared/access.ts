import { AppError } from './errors';

export type FamilyRole = 'owner' | 'admin' | 'member';
export type FamilyUserStatus = 'active' | 'disabled' | 'removed';
export type ManageableRole = Exclude<FamilyRole, 'owner'>;

export interface MembershipRecord {
  familyId: string;
  role: FamilyRole;
  status: FamilyUserStatus;
}

export interface InvitationState {
  familyId: string;
  email: string;
  expiresAtMs: number;
  accepted: boolean;
  revoked: boolean;
}

export interface AcceptContext {
  verifiedEmail: string;
  nowMs: number;
  invitation: InvitationState | null;
  familyExists: boolean;
  existingMembership: MembershipRecord | null;
}

/**
 * Pure authorization rules mirroring the database constraints that used to be
 * enforced by Postgres RPCs. Each function returns an AppError when the action
 * must be rejected, or null when it is allowed.
 */

export function checkActiveManager(
  actor: MembershipRecord | null,
  familyId: string,
): AppError | null {
  if (!actor || actor.familyId !== familyId || actor.status !== 'active') {
    return new AppError(403, 'forbidden');
  }
  if (actor.role !== 'owner' && actor.role !== 'admin') {
    return new AppError(403, 'forbidden');
  }
  return null;
}

export function checkAddUserToFamily(
  actor: MembershipRecord | null,
  target: MembershipRecord | null,
  actorId: string,
  targetId: string,
  familyId: string,
): AppError | null {
  const actorError = checkActiveManager(actor, familyId);
  if (actorError) return actorError;
  if (actorId === targetId) return new AppError(400, 'cannot_modify_self');
  if (!target) return new AppError(404, 'target_not_found');
  if (target.familyId === familyId) {
    return target.status === 'active'
      ? new AppError(409, 'already_member')
      : new AppError(409, 'target_not_active');
  }
  if (target.role === 'owner') return new AppError(409, 'owner_cannot_switch_family');
  return null;
}

export function checkSetRole(
  actor: MembershipRecord | null,
  target: MembershipRecord | null,
  actorId: string,
  targetId: string,
  familyId: string,
  newRole: string,
): AppError | null {
  const actorError = checkActiveManager(actor, familyId);
  if (actorError) return actorError;
  if (newRole !== 'admin' && newRole !== 'member') return new AppError(400, 'invalid_role');

  if (!target || target.familyId !== familyId) return new AppError(404, 'target_not_found');
  if (actorId === targetId) return new AppError(400, 'cannot_modify_self');
  if (target.status !== 'active') return new AppError(409, 'target_not_active');
  if (target.role === 'owner') return new AppError(403, 'cannot_modify_owner');
  if (actor?.role === 'admin' && target.role === 'admin') {
    return new AppError(403, 'admin_cannot_modify_admin');
  }
  return null;
}

export function checkSetStatus(
  actor: MembershipRecord | null,
  target: MembershipRecord | null,
  actorId: string,
  targetId: string,
  familyId: string,
  nextStatus: string,
): AppError | null {
  const actorError = checkActiveManager(actor, familyId);
  if (actorError) return actorError;
  if (nextStatus !== 'active' && nextStatus !== 'disabled' && nextStatus !== 'removed') {
    return new AppError(400, 'invalid_status');
  }

  if (!target || target.familyId !== familyId) return new AppError(404, 'target_not_found');
  if (actorId === targetId) return new AppError(400, 'cannot_modify_self');
  if (target.role === 'owner') return new AppError(403, 'cannot_modify_owner');
  if (actor?.role === 'admin' && target.role === 'admin') {
    return new AppError(403, 'admin_cannot_modify_admin');
  }
  if (target.status === 'removed' && nextStatus !== 'removed') {
    return new AppError(409, 'removed_member_requires_invite');
  }
  return null;
}

export function checkTransferOwnership(
  actor: MembershipRecord | null,
  target: MembershipRecord | null,
  actorId: string,
  targetId: string,
  familyId: string,
): AppError | null {
  if (!actor || actor.familyId !== familyId || actor.status !== 'active' || actor.role !== 'owner') {
    return new AppError(403, 'forbidden');
  }
  if (!target || target.familyId !== familyId) return new AppError(404, 'target_not_found');
  if (actorId === targetId) return new AppError(400, 'cannot_modify_self');
  if (target.status !== 'active') return new AppError(409, 'target_not_active');
  if (target.role === 'owner') return new AppError(403, 'cannot_modify_owner');
  return null;
}

/** Invitations to an already-active address in the same family are rejected. */
export function checkInviteNotActiveMember(activeDirectoryEmails: readonly string[], email: string): AppError | null {
  if (activeDirectoryEmails.includes(email)) {
    return new AppError(409, 'already_active_email');
  }
  return null;
}

/**
 * Validates an invitation found by id or by email before acceptance.
 * A mismatched email deliberately returns "not found" so links cannot be
 * probed with a different account.
 */
export function checkInvitationForAcceptance(
  invitation: InvitationState | null,
  verifiedEmail: string,
  nowMs: number,
): AppError | null {
  if (!invitation) return new AppError(404, 'invitation_not_found');
  if (invitation.email !== verifiedEmail) return new AppError(404, 'invitation_not_found');
  if (invitation.accepted || invitation.revoked) return new AppError(404, 'invitation_not_found');
  if (invitation.expiresAtMs <= nowMs) return new AppError(410, 'invitation_expired');
  return null;
}

export function checkAcceptance(context: AcceptContext): AppError | null {
  const invitationError = checkInvitationForAcceptance(context.invitation, context.verifiedEmail, context.nowMs);
  if (invitationError) return invitationError;

  const invitation = context.invitation as InvitationState;
  if (!context.familyExists) return new AppError(404, 'family_not_found');

  const existing = context.existingMembership;
  if (existing && existing.familyId === invitation.familyId) {
    if (existing.status === 'active') return new AppError(409, 'already_member');
    return null;
  }
  // A login that already belongs to a different family can accept the
  // invitation: acceptance moves its active family to the inviting family.
  // An owner must transfer ownership first so the family they leave is not
  // left without an owner.
  if (existing && existing.role === 'owner') {
    return new AppError(409, 'owner_cannot_switch_family');
  }
  return null;
}
