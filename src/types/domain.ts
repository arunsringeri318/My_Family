export type FamilyRole = 'owner' | 'admin' | 'member';
export type FamilyUserStatus = 'active' | 'disabled' | 'removed';
import type { BloodGroup, CustomField, Gender, RelationshipType } from '../shared/validation';

export type { RelationshipType };

export type InviteRole = 'admin' | 'member';
export type FamilyEventType = 'anniversary' | 'custom';

export interface Family {
  id: string;
  name: string;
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


export interface FamilyMember {
  id: string;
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
  createdBy: string;
  updatedBy: string;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface FamilyRelationship {
  id: string;
  fromMemberId: string;
  toMemberId: string;
  type: RelationshipType;
  createdBy: string;
  createdAt: string | null;
}

export interface FamilyEvent {
  id: string;
  title: string;
  date: string;
  type: FamilyEventType;
  recurring: boolean;
  notes: string | null;
  createdBy: string;
  updatedBy: string;
  createdAt: string | null;
  updatedAt: string | null;
}


export interface FamilyReminder {
  id: string;
  title: string;
  date: string;
  time: string | null;
  notes: string | null;
  done: boolean;
  createdBy: string;
  updatedBy: string;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface GrowthEntry {
  id: string;
  infantName: string;
  date: string;
  weightKg: number | null;
  heightCm: number | null;
  customFields: CustomField[];
  notes: string | null;
  createdBy: string;
  updatedBy: string;
  createdAt: string | null;
  updatedAt: string | null;
}
