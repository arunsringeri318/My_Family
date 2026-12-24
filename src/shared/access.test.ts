import { describe, expect, it } from 'vitest';
import {
  checkAcceptance,
  checkActiveManager,
  checkInviteNotActiveMember,
  checkSetRole,
  checkSetStatus,
  checkTransferOwnership,
  type MembershipRecord,
} from './access';

const FAMILY = 'family-1';
const OTHER_FAMILY = 'family-2';
const NOW = 1_800_000_000_000;

const owner: MembershipRecord = { familyId: FAMILY, role: 'owner', status: 'active' };
const admin: MembershipRecord = { familyId: FAMILY, role: 'admin', status: 'active' };
const member: MembershipRecord = { familyId: FAMILY, role: 'member', status: 'active' };
const disabled: MembershipRecord = { familyId: FAMILY, role: 'member', status: 'disabled' };
const removed: MembershipRecord = { familyId: FAMILY, role: 'member', status: 'removed' };

function codeOf(result: { code: string } | null): string | null {
  return result ? result.code : null;
}

describe('checkActiveManager', () => {
  it('allows active owners and admins of the same family only', () => {
    expect(checkActiveManager(owner, FAMILY)).toBeNull();
    expect(checkActiveManager(admin, FAMILY)).toBeNull();
    expect(codeOf(checkActiveManager(member, FAMILY))).toBe('forbidden');
    expect(codeOf(checkActiveManager(disabled, FAMILY))).toBe('forbidden');
    expect(codeOf(checkActiveManager(null, FAMILY))).toBe('forbidden');
    expect(codeOf(checkActiveManager({ ...owner, familyId: OTHER_FAMILY }, FAMILY))).toBe('forbidden');
  });
});

describe('checkSetRole', () => {
  it('lets owners and admins promote/demote active non-owner accounts', () => {
    expect(checkSetRole(owner, member, 'owner', 'member', FAMILY, 'admin')).toBeNull();
    expect(checkSetRole(admin, member, 'admin', 'member', FAMILY, 'admin')).toBeNull();
    expect(checkSetRole(owner, admin, 'owner', 'admin', FAMILY, 'member')).toBeNull();
  });

  it('rejects invalid roles, self changes, owners and inactive targets', () => {
    expect(codeOf(checkSetRole(owner, member, 'owner', 'member', FAMILY, 'owner'))).toBe('invalid_role');
    expect(codeOf(checkSetRole(owner, owner, 'owner', 'owner', FAMILY, 'member'))).toBe('cannot_modify_self');
    expect(codeOf(checkSetRole(owner, owner, 'owner', 'owner2', FAMILY, 'member'))).toBe('cannot_modify_owner');
    expect(codeOf(checkSetRole(owner, disabled, 'owner', 'disabled', FAMILY, 'admin'))).toBe('target_not_active');
    expect(codeOf(checkSetRole(owner, null, 'owner', 'ghost', FAMILY, 'admin'))).toBe('target_not_found');
    expect(codeOf(checkSetRole(member, disabled, 'member', 'disabled', FAMILY, 'admin'))).toBe('forbidden');
  });

  it('stops admins from changing other admins', () => {
    expect(codeOf(checkSetRole(admin, admin, 'admin-1', 'admin-2', FAMILY, 'member'))).toBe(
      'admin_cannot_modify_admin',
    );
  });
});

describe('checkSetStatus', () => {
  it('lets managers pause, remove and restore non-owner accounts', () => {
    expect(checkSetStatus(owner, member, 'owner', 'member', FAMILY, 'disabled')).toBeNull();
    expect(checkSetStatus(admin, member, 'admin', 'member', FAMILY, 'removed')).toBeNull();
    expect(checkSetStatus(owner, disabled, 'owner', 'disabled', FAMILY, 'active')).toBeNull();
    expect(checkSetStatus(owner, removed, 'owner', 'removed', FAMILY, 'removed')).toBeNull();
  });

  it('requires a fresh invitation to restore removed accounts', () => {
    expect(codeOf(checkSetStatus(owner, removed, 'owner', 'removed', FAMILY, 'active'))).toBe(
      'removed_member_requires_invite',
    );
    expect(codeOf(checkSetStatus(owner, removed, 'owner', 'removed', FAMILY, 'disabled'))).toBe(
      'removed_member_requires_invite',
    );
  });

  it('rejects invalid statuses, self changes and owner changes', () => {
    expect(codeOf(checkSetStatus(owner, member, 'owner', 'member', FAMILY, 'deleted'))).toBe('invalid_status');
    expect(codeOf(checkSetStatus(owner, owner, 'owner', 'owner', FAMILY, 'disabled'))).toBe('cannot_modify_self');
    expect(codeOf(checkSetStatus(owner, owner, 'owner', 'owner2', FAMILY, 'disabled'))).toBe('cannot_modify_owner');
    expect(codeOf(checkSetStatus(admin, admin, 'admin-1', 'admin-2', FAMILY, 'disabled'))).toBe(
      'admin_cannot_modify_admin',
    );
    expect(codeOf(checkSetStatus(member, disabled, 'member', 'disabled', FAMILY, 'disabled'))).toBe('forbidden');
  });
});

describe('checkTransferOwnership', () => {
  it('lets only the owner transfer to another active member', () => {
    expect(checkTransferOwnership(owner, member, 'owner', 'member', FAMILY)).toBeNull();
    expect(checkTransferOwnership(owner, admin, 'owner', 'admin', FAMILY)).toBeNull();
    expect(codeOf(checkTransferOwnership(admin, member, 'admin', 'member', FAMILY))).toBe('forbidden');
    expect(codeOf(checkTransferOwnership(owner, disabled, 'owner', 'disabled', FAMILY))).toBe('target_not_active');
  });
});

describe('invitations', () => {
  const pending = {
    familyId: FAMILY,
    email: 'invitee@example.com',
    expiresAtMs: NOW + 60_000,
    accepted: false,
    revoked: false,
  };

  it('rejects active addresses and accepts new ones', () => {
    expect(codeOf(checkInviteNotActiveMember(['member@example.com'], 'member@example.com'))).toBe(
      'already_active_email',
    );
    expect(checkInviteNotActiveMember(['member@example.com'], 'new@example.com')).toBeNull();
  });

  it('binds acceptance to the exact verified invited email', () => {
    const base = {
      verifiedEmail: 'invitee@example.com',
      nowMs: NOW,
      invitation: pending,
      familyExists: true,
      existingMembership: null,
    };
    expect(checkAcceptance(base)).toBeNull();
    expect(codeOf(checkAcceptance({ ...base, verifiedEmail: 'other@example.com' }))).toBe('invitation_not_found');
    expect(codeOf(checkAcceptance({ ...base, invitation: { ...pending, accepted: true } }))).toBe(
      'invitation_not_found',
    );
    expect(codeOf(checkAcceptance({ ...base, invitation: { ...pending, revoked: true } }))).toBe(
      'invitation_not_found',
    );
    expect(codeOf(checkAcceptance({ ...base, nowMs: NOW + 60_000 }))).toBe('invitation_expired');
    expect(codeOf(checkAcceptance({ ...base, invitation: null }))).toBe('invitation_not_found');
    expect(codeOf(checkAcceptance({ ...base, familyExists: false }))).toBe('family_not_found');
  });

  it('enforces one family per login', () => {
    const base = {
      verifiedEmail: 'invitee@example.com',
      nowMs: NOW,
      invitation: pending,
      familyExists: true,
      existingMembership: null,
    };
    expect(codeOf(checkAcceptance({ ...base, existingMembership: { familyId: OTHER_FAMILY, role: 'member', status: 'active' } }))).toBe(
      'already_belongs_to_other_family',
    );
    expect(codeOf(checkAcceptance({ ...base, existingMembership: member }))).toBe('already_member');
    // A disabled or removed member of the *same* family can be re-activated by a fresh invitation.
    expect(checkAcceptance({ ...base, existingMembership: disabled })).toBeNull();
    expect(checkAcceptance({ ...base, existingMembership: removed })).toBeNull();
  });
});
