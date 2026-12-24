export type FamilyRole = 'owner' | 'admin' | 'member';
export type FamilyUserStatus = 'active' | 'disabled' | 'removed';
export type InviteRole = 'admin' | 'member';

export interface Family {
  id: string;
  name: string;
  currencyCode: string;
  adultAgeThreshold: number;
}

export interface Membership {
  id: string;
  familyId: string;
  userId: string;
  role: FamilyRole;
  status: FamilyUserStatus;
  joinedAt: string | null;
  family: Family | null;
}

export interface FamilyUserDirectoryRow {
  user_id: string;
  email: string;
  role: FamilyRole;
  status: FamilyUserStatus;
  joined_at: string | null;
  created_at: string;
}

export interface InvitationRow {
  id: string;
  email: string;
  role: InviteRole;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface FamilyCounts {
  profiles: number;
  logins: number;
  pendingInvitations: number;
}

export function isOwner(role: FamilyRole | undefined | null): boolean {
  return role === 'owner';
}

export function canManageAccess(role: FamilyRole | undefined | null): boolean {
  return role === 'owner' || role === 'admin';
}
