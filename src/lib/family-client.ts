import { AppError } from '../shared/errors';
import { appBaseUrl } from './api';
import {
  acceptInvitation as acceptInvitationAction,
  addUserToFamily as addUserToFamilyAction,
  bootstrapFamily as bootstrapFamilyAction,
  ensureUserProfile as ensureUserProfileAction,
  inviteMember as inviteMemberAction,
  manageFamilyUser as manageFamilyUserAction,
  revokeInvitation as revokeInvitationAction,
  type Actor,
  type AddUserToFamilyInput,
  type FamilySummary,
  type InvitationSummary,
  type ManageFamilyUserInput,
} from './family-actions';
import { getFirebaseAuth, getFirebaseDb } from './firebase';

/**
 * Thin browser wrappers that bind the signed-in Firebase user and the app's
 * Firestore instance to the client-side family actions.
 */
function currentActor(): Actor {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new AppError(401, 'not_authenticated');
  if (!user.email) throw new AppError(403, 'email_not_verified');
  return { uid: user.uid, email: user.email };
}

export function bootstrapFamily(familyName: string): Promise<FamilySummary> {
  return bootstrapFamilyAction(getFirebaseDb(), currentActor(), familyName);
}

export function inviteMember(input: unknown): Promise<InvitationSummary> {
  return inviteMemberAction(getFirebaseDb(), currentActor(), input, { appBaseUrl: appBaseUrl() });
}

export function acceptInvitation(invitationId: string | null): Promise<{ familyId: string }> {
  return acceptInvitationAction(getFirebaseDb(), currentActor(), invitationId);
}

export function manageFamilyUser(input: ManageFamilyUserInput) {
  return manageFamilyUserAction(getFirebaseDb(), currentActor(), input);
}

export function addUserToFamily(input: AddUserToFamilyInput) {
  return addUserToFamilyAction(getFirebaseDb(), currentActor(), input);
}

export function ensureUserProfile(displayName?: string | null) {
  return ensureUserProfileAction(getFirebaseDb(), currentActor(), displayName);
}

export function revokeInvitation(familyId: string, invitationId: string): Promise<{ revoked: true }> {
  return revokeInvitationAction(getFirebaseDb(), currentActor(), familyId, invitationId);
}
