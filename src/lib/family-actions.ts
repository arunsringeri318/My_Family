import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
  type DocumentReference,
  type DocumentSnapshot,
  type Firestore,
  type Transaction,
} from 'firebase/firestore';
import {
  checkAcceptance,
  checkAddUserToFamily,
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
} from '../shared/access';
import { DEFAULT_APP_BASE_URL } from '../shared/config';
import { AppError, ERROR_MESSAGES, type AppErrorCode } from '../shared/errors';
import {
  isDocumentId,
  normalizeEmail,
  validateFamilyName,
  validateInvitationInput,
  type InvitationInput,
} from '../shared/validation';
import { getFirestoreErrorMessage } from './errors';

/**
 * Stage 1 family operations, implemented directly against Firestore so the app
 * runs on the Firebase Spark (free) plan without Cloud Functions. Security
 * rules in firestore.rules are the authority: every write below is validated
 * again by the rules, and these checks exist to produce clear messages and
 * reject impossible requests before writing.
 *
 * The browser SDK's Transaction can only read individual documents, so list
 * lookups needed to find invitations happen with getDocs() first and every
 * document that is written is re-read inside the transaction before writing.
 */

export interface Actor {
  uid: string;
  email: string;
}

export interface FamilySummary {
  id: string;
  name: string;
  adultAgeThreshold: number;
}

export interface InvitationSummary {
  id: string;
  familyId: string;
  email: string;
  role: ManageableRole;
  expiresAt: string;
  createdAt: string;
  inviteUrl: string;
}

export type ManageFamilyUserInput =
  | { action: 'set_role'; familyId: string; targetUserId: string; role: string }
  | { action: 'set_status'; familyId: string; targetUserId: string; status: string }
  | { action: 'transfer_ownership'; familyId: string; targetUserId: string };

export interface InviteOptions {
  appBaseUrl?: string;
}

const DEFAULT_ADULT_AGE = 18;
const INVITATIONS = 'invitations';
const DAY_MS = 24 * 60 * 60 * 1000;

function userRef(db: Firestore, uid: string) {
  return doc(db, 'familyUsers', uid);
}

function userProfileRef(db: Firestore, uid: string) {
  return doc(db, 'users', uid);
}

function cleanDisplayName(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, 120) : '';
}

/**
 * Keeps the app-wide login directory (users/{uid}) in sync for the caller.
 * Managers can list this collection to find any logged-in account and add it
 * to their family, so it intentionally contains only the email and display
 * name already held by Firebase Authentication.
 */
async function syncUserProfile(
  transaction: Transaction,
  db: Firestore,
  uid: string,
  email: string,
  displayName?: string | null,
): Promise<void> {
  const ref = userProfileRef(db, uid);
  const snapshot = await transaction.get(ref);
  const normalizedEmail = normalizeEmail(email);
  const name = displayName === undefined || displayName === null
    ? cleanDisplayName(snapshot.get('displayName'))
    : cleanDisplayName(displayName);

  if (!snapshot.exists()) {
    transaction.set(ref, {
      email: normalizedEmail,
      displayName: name,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return;
  }

  const currentEmail = normalizeEmail(String(snapshot.get('email') ?? ''));
  if (currentEmail !== normalizedEmail || cleanDisplayName(snapshot.get('displayName')) !== name) {
    transaction.update(ref, {
      email: normalizedEmail,
      displayName: name,
      updatedAt: serverTimestamp(),
    });
  }
}

/** Creates or refreshes the caller's entry in the app-wide login directory. */
export async function ensureUserProfile(
  db: Firestore,
  actor: Actor,
  displayName?: string | null,
): Promise<{ userId: string }> {
  const caller = requireActor(actor);
  try {
    await runTransaction(db, (transaction) =>
      syncUserProfile(transaction, db, caller.uid, caller.email, displayName),
    );
    return { userId: caller.uid };
  } catch (error) {
    throw toActionError(error, 'forbidden');
  }
}

function familyRef(db: Firestore, familyId: string) {
  return doc(db, 'families', familyId);
}

function directoryRef(db: Firestore, familyId: string, uid: string) {
  return doc(db, 'families', familyId, 'directory', uid);
}

function invitationRef(db: Firestore, invitationId: string) {
  return doc(db, INVITATIONS, invitationId);
}

function toMillis(value: unknown): number {
  if (value && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  return 0;
}

function toMembership(snapshot: DocumentSnapshot | undefined): MembershipRecord | null {
  if (!snapshot?.exists()) return null;
  const data = snapshot.data();
  if (!data) return null;
  const { familyId, role, status } = data as Record<string, unknown>;
  if (typeof familyId !== 'string') return null;
  if (role !== 'owner' && role !== 'admin' && role !== 'member') return null;
  if (status !== 'active' && status !== 'disabled' && status !== 'removed') return null;
  return { familyId, role, status };
}

function invitationState(snapshot: DocumentSnapshot): InvitationState {
  const data = snapshot.data() ?? {};
  return {
    familyId: String(data.familyId ?? ''),
    email: String(data.email ?? '').toLowerCase(),
    expiresAtMs: toMillis(data.expiresAt),
    accepted: data.acceptedAt != null,
    revoked: data.revokedAt != null,
  };
}

function isPendingInvitation(snapshot: DocumentSnapshot, email?: string): boolean {
  if (!snapshot.exists()) return false;
  if (snapshot.get('acceptedAt') != null || snapshot.get('revokedAt') != null) return false;
  if (email !== undefined && String(snapshot.get('email') ?? '').toLowerCase() !== email) return false;
  return true;
}

function requireActor(actor: Actor): Actor {
  const uid = typeof actor?.uid === 'string' ? actor.uid : '';
  const email = typeof actor?.email === 'string' ? normalizeEmail(actor.email) : '';
  if (!uid) throw new AppError(401, 'not_authenticated');
  if (!email) throw new AppError(403, 'email_not_verified');
  return { uid, email };
}

/** Converts Firestore rule/transport failures into safe user-facing errors. */
function toActionError(error: unknown, permissionFallback: AppErrorCode): Error {
  if (error instanceof AppError) return error;
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  if (code === 'permission-denied') return new AppError(403, permissionFallback);
  return new Error(getFirestoreErrorMessage(error, ERROR_MESSAGES.internal_error));
}

async function requireLiveFamily(transaction: Transaction, db: Firestore, familyId: string): Promise<void> {
  const snapshot = await transaction.get(familyRef(db, familyId));
  if (!snapshot.exists() || snapshot.get('deletedAt') != null) {
    throw new AppError(404, 'family_not_found');
  }
}

/**
 * Creates the caller's family and makes them its active Owner in one atomic
 * batch: families/{id}, familyUsers/{uid} and the owner's directory entry.
 */
export async function bootstrapFamily(db: Firestore, actor: Actor, familyName: string): Promise<FamilySummary> {
  const caller = requireActor(actor);
  const nameResult = validateFamilyName(familyName);
  if (!nameResult.ok) throw new AppError(400, 'family_name_invalid');
  const name = nameResult.value;

  try {
    return await runTransaction(db, async (transaction) => {
      const existing = await transaction.get(userRef(db, caller.uid));
      if (existing.exists()) throw new AppError(409, 'already_belongs_to_family');
      await syncUserProfile(transaction, db, caller.uid, caller.email);

      const newFamilyRef = doc(collection(db, 'families'));
      const familyId = newFamilyRef.id;

      transaction.set(newFamilyRef, {
        name,
        adultAgeThreshold: DEFAULT_ADULT_AGE,
        ownerId: caller.uid,
        createdBy: caller.uid,
        updatedBy: caller.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        deletedAt: null,
      });
      transaction.set(userRef(db, caller.uid), {
        familyId,
        role: 'owner',
        status: 'active',
        invitationId: null,
        invitedBy: null,
        joinedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: caller.uid,
        updatedBy: caller.uid,
      });
      transaction.set(directoryRef(db, familyId, caller.uid), {
        email: caller.email,
        role: 'owner',
        status: 'active',
        joinedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return {
        id: familyId,
        name,
        adultAgeThreshold: DEFAULT_ADULT_AGE,
      };
    });
  } catch (error) {
    // A rule rejection at commit time means the account is unverified or the
    // request was otherwise not allowed; an existing membership is caught above.
    throw toActionError(error, 'email_not_verified');
  }
}

/**
 * Creates a single-use invitation bound to the invited email address and
 * returns a shareable link. Any earlier pending invitation for the same
 * address in this family is revoked in the same transaction.
 */
export async function inviteMember(
  db: Firestore,
  actor: Actor,
  input: unknown,
  options: InviteOptions = {},
): Promise<InvitationSummary> {
  const caller = requireActor(actor);
  const parsed = validateInvitationInput(input);
  if (!parsed.ok) throw new AppError(400, 'invalid_invitation');
  const { email, role, expiresInDays }: InvitationInput = parsed.value;
  const base = (options.appBaseUrl ?? DEFAULT_APP_BASE_URL).replace(/\/+$/, '');

  try {
    return await runTransaction(db, async (transaction) => {
      const actorMembership = toMembership(await transaction.get(userRef(db, caller.uid)));
      const actorError = checkActiveManager(actorMembership, actorMembership?.familyId ?? '');
      if (actorError) throw actorError;
      const familyId = (actorMembership as MembershipRecord).familyId;

      await requireLiveFamily(transaction, db, familyId);

      // Active directory emails and older pending invitations are looked up
      // outside the transaction (the web SDK cannot query inside one); every
      // document we modify is re-read below before any write.
      const activeEmails = await getDocs(collection(db, 'families', familyId, 'directory'));
      const active = activeEmails.docs
        .filter((entry) => entry.get('status') === 'active')
        .map((entry) => String(entry.get('email') ?? '').toLowerCase());
      const activeError = checkInviteNotActiveMember(active, email);
      if (activeError) throw activeError;

      const existingInvites = await getDocs(
        query(collection(db, INVITATIONS), where('familyId', '==', familyId)),
      );
      const toRevoke: DocumentReference[] = [];
      for (const candidate of existingInvites.docs) {
        if (String(candidate.get('email') ?? '').toLowerCase() !== email) continue;
        const fresh = await transaction.get(candidate.ref);
        if (isPendingInvitation(fresh, email)) toRevoke.push(candidate.ref);
      }

      const nowMs = Date.now();
      const expiresAt = Timestamp.fromMillis(nowMs + expiresInDays * DAY_MS);
      const newInviteRef = doc(collection(db, INVITATIONS));

      for (const ref of toRevoke) {
        transaction.update(ref, { revokedAt: serverTimestamp(), updatedAt: serverTimestamp() });
      }
      transaction.set(newInviteRef, {
        familyId,
        email,
        role,
        invitedBy: caller.uid,
        expiresAt,
        acceptedAt: null,
        acceptedBy: null,
        revokedAt: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return {
        id: newInviteRef.id,
        familyId,
        email,
        role,
        expiresAt: expiresAt.toDate().toISOString(),
        createdAt: new Date(nowMs).toISOString(),
        inviteUrl: `${base}/accept-invite?invitation=${encodeURIComponent(newInviteRef.id)}`,
      };
    });
  } catch (error) {
    throw toActionError(error, 'forbidden');
  }
}

async function findNewestPendingInvitationId(db: Firestore, email: string): Promise<string | null> {
  const byEmail = await getDocs(
    query(
      collection(db, INVITATIONS),
      where('email', '==', email),
      orderBy('createdAt', 'desc'),
      limit(20),
    ),
  );
  const pending = byEmail.docs.find((entry) => isPendingInvitation(entry, email));
  return pending?.id ?? null;
}

async function acceptInvitationById(
  db: Firestore,
  caller: Actor,
  invitationId: string,
): Promise<{ familyId: string }> {
  return runTransaction(db, async (transaction) => {
    const membershipSnap = await transaction.get(userRef(db, caller.uid));
    const existingMembership = toMembership(membershipSnap);
    const invitationSnap = await transaction.get(invitationRef(db, invitationId));
    if (!invitationSnap.exists()) throw new AppError(404, 'invitation_not_found');

    const invitation = invitationState(invitationSnap);
    const nowMs = Date.now();
    const invitationError = checkInvitationForAcceptance(invitation, caller.email, nowMs);
    if (invitationError) throw invitationError;

    // The invitee cannot read the family document before joining; the write
    // rules enforce liveFamilyAfter() at commit time, so only membership state
    // is checked here.
    const acceptanceError = checkAcceptance({
      verifiedEmail: caller.email,
      nowMs,
      invitation,
      familyExists: true,
      existingMembership,
    });
    if (acceptanceError) throw acceptanceError;

    const invitedRole = invitationSnap.get('role');
    if (invitedRole !== 'admin' && invitedRole !== 'member') {
      throw new AppError(500, 'internal_error');
    }
    const role: FamilyRole = invitedRole;
    const invitedByValue = typeof invitationSnap.get('invitedBy') === 'string'
      ? (invitationSnap.get('invitedBy') as string)
      : null;

    await syncUserProfile(transaction, db, caller.uid, caller.email);

    // The directory entry is not readable by a paused/removed member, so it is
    // not read here; update() preserves createdAt and the rules verify that the
    // directory matches the membership document after the commit.
    const targetDirectoryRef = directoryRef(db, invitation.familyId, caller.uid);
    const isSameFamily = existingMembership?.familyId === invitation.familyId;

    if (existingMembership && isSameFamily) {
      transaction.update(membershipSnap.ref, {
        role,
        status: 'active',
        invitationId: invitationSnap.id,
        invitedBy: invitedByValue,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        updatedBy: caller.uid,
      });
      // Keep the directory's original createdAt while restoring access.
      transaction.update(targetDirectoryRef, {
        email: caller.email,
        role,
        status: 'active',
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (existingMembership) {
      // The caller already belongs to another family. Accepting the invitation
      // switches their active family, so remove their old directory listing
      // and join the inviting family with a fresh membership timestamp.
      transaction.update(membershipSnap.ref, {
        familyId: invitation.familyId,
        role,
        status: 'active',
        invitationId: invitationSnap.id,
        invitedBy: invitedByValue,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        updatedBy: caller.uid,
      });
      transaction.set(targetDirectoryRef, {
        email: caller.email,
        role,
        status: 'active',
        joinedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      transaction.delete(directoryRef(db, existingMembership.familyId, caller.uid));
    } else {
      transaction.set(membershipSnap.ref, {
        familyId: invitation.familyId,
        role,
        status: 'active',
        invitationId: invitationSnap.id,
        invitedBy: invitedByValue,
        joinedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: caller.uid,
        updatedBy: caller.uid,
      });
      transaction.set(targetDirectoryRef, {
        email: caller.email,
        role,
        status: 'active',
        joinedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    transaction.update(invitationSnap.ref, {
      acceptedAt: serverTimestamp(),
      acceptedBy: caller.uid,
      updatedAt: serverTimestamp(),
    });

    return { familyId: invitation.familyId };
  });
}

/**
 * Accepts an invitation for the caller's verified email. When `invitationId`
 * is null, the newest pending invitation addressed to that email is used.
 */
export async function acceptInvitation(
  db: Firestore,
  actor: Actor,
  invitationId: string | null,
): Promise<{ familyId: string }> {
  const caller = requireActor(actor);
  if (invitationId !== null && !isDocumentId(invitationId)) {
    throw new AppError(400, 'invalid_invitation_id');
  }

  try {
    let targetId = invitationId;
    if (targetId === null) {
      targetId = await findNewestPendingInvitationId(db, caller.email);
      if (!targetId) throw new AppError(404, 'invitation_not_found');
    }
    return await acceptInvitationById(db, caller, targetId);
  } catch (error) {
    // A mismatched email or an expired/used link is unreadable under the rules;
    // present it the same way as a missing invitation so links cannot be probed.
    throw toActionError(error, 'invitation_not_found');
  }
}

export interface AddUserToFamilyInput {
  familyId: string;
  targetUserId: string;
  role?: string;
}

/**
 * Adds any already-registered login to a family. When the target currently
 * belongs to another family, their active family moves to this one and the
 * old family's directory entry is removed in the same transaction.
 */
export async function addUserToFamily(
  db: Firestore,
  actor: Actor,
  input: AddUserToFamilyInput,
): Promise<{
  userId: string;
  role: ManageableRole;
  movedFromFamily: boolean;
  wasOwnerOfPreviousFamily: boolean;
}> {
  const caller = requireActor(actor);
  const familyId = (input as { familyId?: unknown }).familyId;
  const targetUserId = (input as { targetUserId?: unknown }).targetUserId;
  const requestedRole = input.role ?? 'member';
  if (!isDocumentId(familyId) || !isDocumentId(targetUserId)) {
    throw new AppError(400, 'invalid_request');
  }
  if (requestedRole !== 'admin' && requestedRole !== 'member') {
    throw new AppError(400, 'invalid_role');
  }

  try {
    return await runTransaction(db, async (transaction) => {
      const actorMembership = toMembership(await transaction.get(userRef(db, caller.uid)));
      const managerError = checkActiveManager(actorMembership, familyId);
      if (managerError) throw managerError;
      await requireLiveFamily(transaction, db, familyId);

      const targetSnap = await transaction.get(userRef(db, targetUserId));
      const target = toMembership(targetSnap);
      const error = checkAddUserToFamily(
        actorMembership,
        target,
        caller.uid,
        targetUserId,
        familyId,
      );
      if (error) throw error;
      if (!target) throw new AppError(404, 'target_not_found');

      const profileSnap = await transaction.get(userProfileRef(db, targetUserId));
      const targetEmail = profileSnap.exists()
        ? normalizeEmail(String(profileSnap.get('email') ?? ''))
        : '';
      if (!targetEmail) throw new AppError(404, 'target_not_found');

      const previousFamilyId = target.familyId;
      const wasOwnerOfPreviousFamily = target.role === 'owner';
      transaction.update(userRef(db, targetUserId), {
        familyId,
        role: requestedRole,
        status: 'active',
        invitationId: null,
        invitedBy: caller.uid,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        updatedBy: caller.uid,
      });
      transaction.set(directoryRef(db, familyId, targetUserId), {
        email: targetEmail,
        role: requestedRole,
        status: 'active',
        joinedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      transaction.delete(directoryRef(db, previousFamilyId, targetUserId));

      return {
        userId: targetUserId,
        role: requestedRole,
        movedFromFamily: true,
        wasOwnerOfPreviousFamily,
      };
    });
  } catch (error) {
    throw toActionError(error, 'forbidden');
  }
}

export async function manageFamilyUser(
  db: Firestore,
  actor: Actor,
  input: ManageFamilyUserInput,
): Promise<{ userId: string; role?: ManageableRole; status?: FamilyUserStatus; transferred?: true }> {
  const caller = requireActor(actor);
  const familyId = (input as { familyId?: unknown }).familyId;
  const targetUserId = (input as { targetUserId?: unknown }).targetUserId;
  if (!isDocumentId(familyId) || !isDocumentId(targetUserId)) {
    throw new AppError(400, 'invalid_request');
  }

  try {
    if (input.action === 'set_role') {
      const newRole = input.role;
      if (newRole !== 'admin' && newRole !== 'member') throw new AppError(400, 'invalid_role');
      return await runTransaction(db, async (transaction) => {
        const actorMembership = toMembership(await transaction.get(userRef(db, caller.uid)));
        await requireLiveFamily(transaction, db, familyId);
        const targetSnap = await transaction.get(userRef(db, targetUserId));
        const target = toMembership(targetSnap);
        const error = checkSetRole(actorMembership, target, caller.uid, targetUserId, familyId, newRole);
        if (error) throw error;
        if (target?.role === newRole) return { userId: targetUserId, role: newRole as ManageableRole };

        const targetDirRef = directoryRef(db, familyId, targetUserId);
        const targetDir = await transaction.get(targetDirRef);
        if (!targetDir.exists()) throw new AppError(500, 'internal_error');

        transaction.update(userRef(db, targetUserId), {
          role: newRole,
          updatedAt: serverTimestamp(),
          updatedBy: caller.uid,
        });
        transaction.update(targetDirRef, { role: newRole, updatedAt: serverTimestamp() });
        return { userId: targetUserId, role: newRole as ManageableRole };
      });
    }

    if (input.action === 'set_status') {
      const nextStatus = input.status;
      if (nextStatus !== 'active' && nextStatus !== 'disabled' && nextStatus !== 'removed') {
        throw new AppError(400, 'invalid_status');
      }

      return await runTransaction(db, async (transaction) => {
        const actorRecord = toMembership(await transaction.get(userRef(db, caller.uid)));
        await requireLiveFamily(transaction, db, familyId);
        const targetSnap = await transaction.get(userRef(db, targetUserId));
        const target = toMembership(targetSnap);
        const error = checkSetStatus(actorRecord, target, caller.uid, targetUserId, familyId, nextStatus);
        if (error) throw error;
        if (target?.status === nextStatus) {
          return { userId: targetUserId, status: nextStatus as FamilyUserStatus };
        }

        const targetDirRef = directoryRef(db, familyId, targetUserId);
        const targetDir = await transaction.get(targetDirRef);
        if (!targetDir.exists()) throw new AppError(500, 'internal_error');
        const targetEmail = String(targetDir.get('email') ?? '').toLowerCase();

        const invitesToRevoke: DocumentReference[] = [];
        if (nextStatus === 'disabled' || nextStatus === 'removed') {
          const candidates = await getDocs(query(collection(db, INVITATIONS), where('familyId', '==', familyId)));
          for (const candidate of candidates.docs) {
            if (String(candidate.get('email') ?? '').toLowerCase() !== targetEmail) continue;
            const fresh = await transaction.get(candidate.ref);
            if (isPendingInvitation(fresh, targetEmail)) invitesToRevoke.push(candidate.ref);
          }
        }

        for (const ref of invitesToRevoke) {
          transaction.update(ref, { revokedAt: serverTimestamp(), updatedAt: serverTimestamp() });
        }
        transaction.update(userRef(db, targetUserId), {
          status: nextStatus,
          updatedAt: serverTimestamp(),
          updatedBy: caller.uid,
        });
        transaction.update(targetDirRef, { status: nextStatus, updatedAt: serverTimestamp() });
        return { userId: targetUserId, status: nextStatus as FamilyUserStatus };
      });
    }

    if (input.action === 'transfer_ownership') {
      return await runTransaction(db, async (transaction) => {
        const actorMembership = toMembership(await transaction.get(userRef(db, caller.uid)));
        await requireLiveFamily(transaction, db, familyId);
        const target = toMembership(await transaction.get(userRef(db, targetUserId)));
        const error = checkTransferOwnership(actorMembership, target, caller.uid, targetUserId, familyId);
        if (error) throw error;

        const actorDirRef = directoryRef(db, familyId, caller.uid);
        const targetDirRef = directoryRef(db, familyId, targetUserId);
        const actorDir = await transaction.get(actorDirRef);
        const targetDir = await transaction.get(targetDirRef);
        if (!actorDir.exists() || !targetDir.exists()) {
          throw new AppError(500, 'internal_error');
        }

        transaction.update(userRef(db, targetUserId), {
          role: 'owner',
          updatedAt: serverTimestamp(),
          updatedBy: caller.uid,
        });
        transaction.update(userRef(db, caller.uid), {
          role: 'admin',
          updatedAt: serverTimestamp(),
          updatedBy: caller.uid,
        });
        transaction.update(targetDirRef, { role: 'owner', updatedAt: serverTimestamp() });
        transaction.update(actorDirRef, { role: 'admin', updatedAt: serverTimestamp() });
        transaction.update(familyRef(db, familyId), {
          ownerId: targetUserId,
          updatedBy: caller.uid,
          updatedAt: serverTimestamp(),
        });
        return { userId: targetUserId, transferred: true as const };
      });
    }

    throw new AppError(400, 'invalid_action');
  } catch (error) {
    throw toActionError(error, 'forbidden');
  }
}

/** Revokes a pending invitation so its link can no longer be accepted. */
export async function revokeInvitation(
  db: Firestore,
  actor: Actor,
  familyId: string,
  invitationId: string,
): Promise<{ revoked: true }> {
  const caller = requireActor(actor);
  if (!isDocumentId(familyId)) throw new AppError(400, 'invalid_request');
  if (!isDocumentId(invitationId)) throw new AppError(400, 'invalid_invitation_id');

  try {
    return await runTransaction(db, async (transaction) => {
      const actorMembership = toMembership(await transaction.get(userRef(db, caller.uid)));
      const managerError = checkActiveManager(actorMembership, familyId);
      if (managerError) throw managerError;

      const inviteRef = invitationRef(db, invitationId);
      const invite = await transaction.get(inviteRef);
      if (!invite.exists() || invite.get('familyId') !== familyId) {
        throw new AppError(404, 'invitation_not_found');
      }
      if (invite.get('acceptedAt') != null) throw new AppError(409, 'cannot_revoke_accepted');
      if (invite.get('revokedAt') == null) {
        transaction.update(inviteRef, { revokedAt: serverTimestamp(), updatedAt: serverTimestamp() });
      }
      return { revoked: true as const };
    });
  } catch (error) {
    throw toActionError(error, 'forbidden');
  }
}
