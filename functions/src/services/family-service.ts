import { Timestamp, type DocumentSnapshot } from 'firebase-admin/firestore';
import { db } from '../admin';
import {
  checkAcceptance,
  checkActiveManager,
  checkInviteNotActiveMember,
  checkInvitationForAcceptance,
  checkSetRole,
  checkSetStatus,
  checkTransferOwnership,
  type FamilyRole,
  type FamilyUserStatus,
  type InvitationState,
  type ManageableRole,
  type MembershipRecord,
} from '../domain/access';
import { AppError } from '../shared/errors';

const FAMILY_USERS = 'familyUsers';
const FAMILIES = 'families';
const INVITATIONS = 'invitations';
const DEFAULT_CURRENCY = 'INR';
const DEFAULT_ADULT_AGE = 18;

function familyUsersCollection() {
  return db.collection(FAMILY_USERS);
}

function familiesCollection() {
  return db.collection(FAMILIES);
}

function invitationsCollection() {
  return db.collection(INVITATIONS);
}

function directoryCollection(familyId: string) {
  return familiesCollection().doc(familyId).collection('directory');
}

function toMillis(value: unknown): number {
  if (value && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  return 0;
}

function toMembership(snapshot: DocumentSnapshot | undefined): MembershipRecord | null {
  if (!snapshot?.exists) return null;
  const data = snapshot.data();
  if (!data) return null;
  const { familyId, role, status } = data as Record<string, unknown>;
  if (typeof familyId !== 'string') return null;
  if (role !== 'owner' && role !== 'admin' && role !== 'member') return null;
  if (status !== 'active' && status !== 'disabled' && status !== 'removed') return null;
  return { familyId, role, status };
}

async function requireActiveManagerInTransaction(
  transaction: FirebaseFirestore.Transaction,
  actorId: string,
  familyId: string,
): Promise<MembershipRecord> {
  const actorSnap = await transaction.get(familyUsersCollection().doc(actorId));
  const actor = toMembership(actorSnap);
  const error = checkActiveManager(actor, familyId);
  if (error) throw error;
  return actor as MembershipRecord;
}

async function requireLiveFamily(transaction: FirebaseFirestore.Transaction, familyId: string): Promise<void> {
  const familySnap = await transaction.get(familiesCollection().doc(familyId));
  if (!familySnap.exists || familySnap.get('deletedAt') != null) {
    throw new AppError(404, 'family_not_found');
  }
}

export interface FamilySummary {
  id: string;
  name: string;
  currencyCode: string;
  adultAgeThreshold: number;
}

export async function bootstrapFamily(uid: string, email: string, familyName: string): Promise<FamilySummary> {
  return db.runTransaction(async (transaction) => {
    const userRef = familyUsersCollection().doc(uid);
    const existing = await transaction.get(userRef);
    if (existing.exists) throw new AppError(409, 'already_belongs_to_family');

    const familyRef = familiesCollection().doc();
    const now = Timestamp.now();
    const familyId = familyRef.id;

    transaction.set(familyRef, {
      name: familyName,
      currencyCode: DEFAULT_CURRENCY,
      adultAgeThreshold: DEFAULT_ADULT_AGE,
      createdBy: uid,
      updatedBy: uid,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
    transaction.set(userRef, {
      familyId,
      role: 'owner',
      status: 'active',
      invitedBy: null,
      joinedAt: now,
      createdAt: now,
      updatedAt: now,
      createdBy: uid,
      updatedBy: uid,
    });
    transaction.set(directoryCollection(familyId).doc(uid), {
      email,
      role: 'owner',
      status: 'active',
      joinedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    return {
      id: familyId,
      name: familyName,
      currencyCode: DEFAULT_CURRENCY,
      adultAgeThreshold: DEFAULT_ADULT_AGE,
    };
  });
}

export interface InvitationSummary {
  id: string;
  familyId: string;
  email: string;
  role: ManageableRole;
  expiresAt: string;
  createdAt: string;
}

export async function createInvitation(
  actorId: string,
  email: string,
  role: ManageableRole,
  expiresInDays: number,
): Promise<InvitationSummary> {
  return db.runTransaction(async (transaction) => {
    const actorSnap = await transaction.get(familyUsersCollection().doc(actorId));
    const actor = toMembership(actorSnap);
    if (!actor) throw new AppError(403, 'forbidden');
    const actorError = checkActiveManager(actor, actor.familyId);
    if (actorError) throw actorError;

    await requireLiveFamily(transaction, actor.familyId);

    const directorySnap = await transaction.get(directoryCollection(actor.familyId));
    const activeEmails = directorySnap.docs
      .filter((doc) => doc.get('status') === 'active')
      .map((doc) => String(doc.get('email') ?? '').toLowerCase());
    const activeError = checkInviteNotActiveMember(activeEmails, email);
    if (activeError) throw activeError;

    const existingInvites = await transaction.get(
      invitationsCollection().where('familyId', '==', actor.familyId),
    );

    const now = Timestamp.now();
    const expiresAt = Timestamp.fromMillis(now.toMillis() + expiresInDays * 24 * 60 * 60 * 1000);

    // Re-inviting the same address replaces any earlier pending link.
    for (const invite of existingInvites.docs) {
      if (
        invite.get('email') === email &&
        invite.get('acceptedAt') == null &&
        invite.get('revokedAt') == null
      ) {
        transaction.update(invite.ref, { revokedAt: now, updatedAt: now });
      }
    }

    const invitationRef = invitationsCollection().doc();
    transaction.set(invitationRef, {
      familyId: actor.familyId,
      email,
      role,
      invitedBy: actorId,
      expiresAt,
      acceptedAt: null,
      acceptedBy: null,
      revokedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    return {
      id: invitationRef.id,
      familyId: actor.familyId,
      email,
      role,
      expiresAt: expiresAt.toDate().toISOString(),
      createdAt: now.toDate().toISOString(),
    };
  });
}

function invitationStateFromSnapshot(snapshot: DocumentSnapshot): InvitationState {
  return {
    familyId: String(snapshot.get('familyId') ?? ''),
    email: String(snapshot.get('email') ?? '').toLowerCase(),
    expiresAtMs: toMillis(snapshot.get('expiresAt')),
    accepted: snapshot.get('acceptedAt') != null,
    revoked: snapshot.get('revokedAt') != null,
  };
}

function byNewestFirst(a: DocumentSnapshot, b: DocumentSnapshot): number {
  return toMillis(b.get('createdAt')) - toMillis(a.get('createdAt'));
}

export async function acceptInvitation(
  uid: string,
  verifiedEmail: string,
  invitationId: string | null,
): Promise<{ familyId: string }> {
  return db.runTransaction(async (transaction) => {
    const userRef = familyUsersCollection().doc(uid);
    const membershipSnap = await transaction.get(userRef);
    const existingMembership = toMembership(membershipSnap);

    let invitationSnap: DocumentSnapshot | undefined;
    if (invitationId) {
      const snap = await transaction.get(invitationsCollection().doc(invitationId));
      if (snap.exists) invitationSnap = snap;
    } else {
      const byEmail = await transaction.get(invitationsCollection().where('email', '==', verifiedEmail));
      const pending = byEmail.docs
        .filter((doc) => doc.get('acceptedAt') == null && doc.get('revokedAt') == null)
        .sort(byNewestFirst);
      invitationSnap = pending[0];
    }

    if (!invitationSnap) throw new AppError(404, 'invitation_not_found');
    const invitation = invitationStateFromSnapshot(invitationSnap);
    const now = Timestamp.now();

    const invitationError = checkInvitationForAcceptance(invitation, verifiedEmail, now.toMillis());
    if (invitationError) throw invitationError;

    const familySnap = await transaction.get(familiesCollection().doc(invitation.familyId));
    const familyLive = familySnap.exists && familySnap.get('deletedAt') == null;
    const acceptanceError = checkAcceptance({
      verifiedEmail,
      nowMs: now.toMillis(),
      invitation,
      familyExists: familyLive,
      existingMembership,
    });
    if (acceptanceError) throw acceptanceError;

    const directoryRef = directoryCollection(invitation.familyId).doc(uid);
    const directorySnap = await transaction.get(directoryRef);

    const invitedRole = invitationSnap.get('role');
    if (invitedRole !== 'admin' && invitedRole !== 'member') {
      throw new AppError(500, 'internal_error');
    }
    const role: FamilyRole = invitedRole;
    const invitedBy = invitationSnap.get('invitedBy');
    const invitedByValue = typeof invitedBy === 'string' ? invitedBy : null;

    if (existingMembership) {
      transaction.update(userRef, {
        role,
        status: 'active',
        invitedBy: invitedByValue,
        joinedAt: now,
        updatedAt: now,
        updatedBy: uid,
      });
    } else {
      transaction.set(userRef, {
        familyId: invitation.familyId,
        role,
        status: 'active',
        invitedBy: invitedByValue,
        joinedAt: now,
        createdAt: now,
        updatedAt: now,
        createdBy: uid,
        updatedBy: uid,
      });
    }

    transaction.set(directoryRef, {
      email: verifiedEmail,
      role,
      status: 'active',
      joinedAt: now,
      createdAt: directorySnap.exists ? (directorySnap.get('createdAt') ?? now) : now,
      updatedAt: now,
    });

    transaction.update(invitationSnap.ref, {
      acceptedAt: now,
      acceptedBy: uid,
      updatedAt: now,
    });

    return { familyId: invitation.familyId };
  });
}

async function revokePendingInvitations(
  transaction: FirebaseFirestore.Transaction,
  familyId: string,
  email: string,
  now: Timestamp,
): Promise<void> {
  const invites = await transaction.get(invitationsCollection().where('familyId', '==', familyId));
  for (const invite of invites.docs) {
    if (
      String(invite.get('email') ?? '').toLowerCase() === email &&
      invite.get('acceptedAt') == null &&
      invite.get('revokedAt') == null
    ) {
      transaction.update(invite.ref, { revokedAt: now, updatedAt: now });
    }
  }
}

export async function setFamilyUserRole(
  actorId: string,
  familyId: string,
  targetUserId: string,
  newRole: ManageableRole,
): Promise<{ userId: string; role: ManageableRole }> {
  return db.runTransaction(async (transaction) => {
    const actor = await requireActiveManagerInTransaction(transaction, actorId, familyId);
    await requireLiveFamily(transaction, familyId);

    const targetRef = familyUsersCollection().doc(targetUserId);
    const target = toMembership(await transaction.get(targetRef));
    const error = checkSetRole(actor, target, actorId, targetUserId, familyId, newRole);
    if (error) throw error;

    const directoryRef = directoryCollection(familyId).doc(targetUserId);
    const directorySnap = await transaction.get(directoryRef);
    if (!directorySnap.exists) throw new AppError(500, 'internal_error');

    const now = Timestamp.now();
    transaction.update(targetRef, { role: newRole, updatedAt: now, updatedBy: actorId });
    transaction.update(directoryRef, { role: newRole, updatedAt: now });
    return { userId: targetUserId, role: newRole };
  });
}

export async function setFamilyUserStatus(
  actorId: string,
  familyId: string,
  targetUserId: string,
  nextStatus: FamilyUserStatus,
): Promise<{ userId: string; status: FamilyUserStatus }> {
  return db.runTransaction(async (transaction) => {
    const actor = await requireActiveManagerInTransaction(transaction, actorId, familyId);
    await requireLiveFamily(transaction, familyId);

    const targetRef = familyUsersCollection().doc(targetUserId);
    const target = toMembership(await transaction.get(targetRef));
    const error = checkSetStatus(actor, target, actorId, targetUserId, familyId, nextStatus);
    if (error) throw error;

    const directoryRef = directoryCollection(familyId).doc(targetUserId);
    const directorySnap = await transaction.get(directoryRef);
    if (!directorySnap.exists) throw new AppError(500, 'internal_error');
    const targetEmail = String(directorySnap.get('email') ?? '').toLowerCase();

    const now = Timestamp.now();

    // Read pending invitations before any writes. Disabling or removing an
    // account immediately invalidates every pending invitation for its email.
    if (nextStatus === 'disabled' || nextStatus === 'removed') {
      await revokePendingInvitations(transaction, familyId, targetEmail, now);
    }

    transaction.update(targetRef, { status: nextStatus, updatedAt: now, updatedBy: actorId });
    transaction.update(directoryRef, { status: nextStatus, updatedAt: now });
    return { userId: targetUserId, status: nextStatus };
  });
}

export async function transferFamilyOwnership(
  actorId: string,
  familyId: string,
  newOwnerId: string,
): Promise<{ transferred: true }> {
  return db.runTransaction(async (transaction) => {
    const actor = await requireActiveManagerInTransaction(transaction, actorId, familyId);
    await requireLiveFamily(transaction, familyId);

    const targetRef = familyUsersCollection().doc(newOwnerId);
    const target = toMembership(await transaction.get(targetRef));
    const error = checkTransferOwnership(actor, target, actorId, newOwnerId, familyId);
    if (error) throw error;

    const actorRef = familyUsersCollection().doc(actorId);
    const actorDirRef = directoryCollection(familyId).doc(actorId);
    const targetDirRef = directoryCollection(familyId).doc(newOwnerId);
    const [actorDirSnap, targetDirSnap] = await transaction.getAll(actorDirRef, targetDirRef);
    if (!actorDirSnap?.exists || !targetDirSnap?.exists) {
      throw new AppError(500, 'internal_error');
    }

    const now = Timestamp.now();
    transaction.update(targetRef, { role: 'owner', updatedAt: now, updatedBy: actorId });
    transaction.update(actorRef, { role: 'admin', updatedAt: now, updatedBy: actorId });
    transaction.update(targetDirRef, { role: 'owner', updatedAt: now });
    transaction.update(actorDirRef, { role: 'admin', updatedAt: now });
    return { transferred: true };
  });
}

export async function revokeInvitation(
  actorId: string,
  familyId: string,
  invitationId: string,
): Promise<{ revoked: true }> {
  return db.runTransaction(async (transaction) => {
    await requireActiveManagerInTransaction(transaction, actorId, familyId);

    const invitationRef = invitationsCollection().doc(invitationId);
    const invitationSnap = await transaction.get(invitationRef);
    if (!invitationSnap.exists || invitationSnap.get('familyId') !== familyId) {
      throw new AppError(404, 'invitation_not_found');
    }
    if (invitationSnap.get('acceptedAt') != null) {
      throw new AppError(409, 'cannot_revoke_accepted');
    }
    if (invitationSnap.get('revokedAt') == null) {
      const now = Timestamp.now();
      transaction.update(invitationRef, { revokedAt: now, updatedAt: now });
    }
    return { revoked: true };
  });
}
