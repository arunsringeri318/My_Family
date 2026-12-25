/**
 * End-to-end tests for the Spark-plan family flows as the browser runs them:
 * real Firebase Auth accounts, real ID tokens and the Firestore security
 * rules in firestore.rules. No Cloud Functions are involved.
 *
 * They run against the Auth and Firestore emulators using the demo project
 * `demo-my-family`, so no real credentials are needed.
 *
 * Run with: pnpm test:integration
 */
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  applyActionCode,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  reload,
  sendEmailVerification,
  type Auth,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  serverTimestamp,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as actions from '../../src/lib/family-actions';
import { AppError, ERROR_MESSAGES } from '../../src/shared/errors';

const PROJECT_ID = 'demo-my-family';
const AUTH_URL = 'http://127.0.0.1:9098';
const FIRESTORE_URL = 'http://127.0.0.1:8181';
const PASSWORD = 'Family2026';

interface Client {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  actor: () => { uid: string; email: string };
}

const clients: Client[] = [];
let clientSeq = 0;

function makeClient(): Client {
  const app = initializeApp(
    {
      apiKey: 'demo-api-key',
      authDomain: `${PROJECT_ID}.firebaseapp.com`,
      projectId: PROJECT_ID,
      storageBucket: `${PROJECT_ID}.firebasestorage.app`,
      messagingSenderId: '1234567890',
      appId: '1:1234567890:web:integration',
    },
    `integration-client-${++clientSeq}`,
  );
  const auth = getAuth(app);
  connectAuthEmulator(auth, AUTH_URL, { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', 8181);
  const client: Client = {
    app,
    auth,
    db,
    actor: () => {
      const user = auth.currentUser;
      if (!user?.email) throw new Error('Client is not signed in');
      return { uid: user.uid, email: user.email };
    },
  };
  clients.push(client);
  return client;
}

async function verifyEmail(client: Client, email: string): Promise<void> {
  const user = client.auth.currentUser;
  if (!user) throw new Error('Client is not signed in');
  await sendEmailVerification(user);

  // The Auth emulator records outgoing email action codes; use the real code
  // with applyActionCode, exactly like the /auth/action page does.
  let oobCode: string | undefined;
  for (let attempt = 0; attempt < 20 && !oobCode; attempt += 1) {
    const response = await fetch(`${AUTH_URL}/emulator/v1/projects/${PROJECT_ID}/oobCodes`);
    const payload = (await response.json()) as {
      oobCodes?: Array<{ email?: string; oobCode?: string; requestType?: string }>;
    };
    const match = (payload.oobCodes ?? []).find(
      (entry) => entry.email === email && entry.requestType === 'VERIFY_EMAIL',
    );
    oobCode = match?.oobCode;
    if (!oobCode) await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (!oobCode) throw new Error(`No verification code was recorded for ${email}`);

  await applyActionCode(client.auth, oobCode);
  await reload(user);
  await user.getIdToken(true);
  if (!user.emailVerified) throw new Error(`${email} was not marked verified`);
}

async function signUpVerified(client: Client, email: string): Promise<void> {
  await createUserWithEmailAndPassword(client.auth, email, PASSWORD);
  await verifyEmail(client, email);
}

async function expectActionError(promise: Promise<unknown>, code: keyof typeof ERROR_MESSAGES): Promise<void> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code, (error as Error).message).toBe(code);
    return;
  }
  throw new Error(`Expected action to fail with ${code}`);
}

async function clearEmulators(): Promise<void> {
  await fetch(`${FIRESTORE_URL}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`, {
    method: 'DELETE',
  });
  await fetch(`${AUTH_URL}/emulator/v1/projects/${PROJECT_ID}/accounts`, { method: 'DELETE' });
}

async function familyMembership(client: Client, uid: string): Promise<Record<string, unknown> | null> {
  // Each user may read their own membership document under the security rules.
  const snapshot = await getDoc(doc(client.db, 'familyUsers', uid));
  return snapshot.exists() ? (snapshot.data() as Record<string, unknown>) : null;
}

beforeAll(async () => {
  // Fail fast with a clear message if the emulators are not running.
  const [authResponse, firestoreResponse] = await Promise.all([
    fetch(`${AUTH_URL}/`).catch(() => null),
    fetch(`${FIRESTORE_URL}/`).catch(() => null),
  ]);
  if (!authResponse || !firestoreResponse) {
    throw new Error('Firebase emulators are not running. Start them through `pnpm test:integration`.');
  }
});

beforeEach(async () => {
  await clearEmulators();
});

afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => deleteApp(client.app).catch(() => undefined)));
});

afterAll(async () => {
  await clearEmulators();
});

describe('bootstrapFamily', () => {
  it('requires a verified email, then creates a family owned by the caller exactly once', async () => {
    const owner = makeClient();
    await createUserWithEmailAndPassword(owner.auth, 'owner@example.test', PASSWORD);

    await expectActionError(
      actions.bootstrapFamily(owner.db, owner.actor(), 'Our Family'),
      'email_not_verified',
    );

    await verifyEmail(owner, 'owner@example.test');
    await expectActionError(
      actions.bootstrapFamily(owner.db, owner.actor(), '   '),
      'family_name_invalid',
    );

    const family = await actions.bootstrapFamily(owner.db, owner.actor(), '  Our   Family  ');
    expect(family.name).toBe('Our Family');
    expect(family.adultAgeThreshold).toBe(18);

    const membership = await familyMembership(owner, owner.actor().uid);
    expect(membership).toMatchObject({
      familyId: family.id,
      role: 'owner',
      status: 'active',
    });

    // The browser client can now read its own membership and the family document.
    const familyDoc = await getDoc(doc(owner.db, 'families', family.id));
    expect(familyDoc.exists()).toBe(true);
    expect(familyDoc.data()?.name).toBe('Our Family');

    await expectActionError(
      actions.bootstrapFamily(owner.db, owner.actor(), 'Second Family'),
      'already_belongs_to_family',
    );
  });
});

describe('invitations, roles and ownership transfer', () => {
  it('runs the complete access-management lifecycle through Firestore rules', async () => {
    const owner = makeClient();
    await signUpVerified(owner, 'owner@example.test');
    const family = await actions.bootstrapFamily(owner.db, owner.actor(), 'Our Family');

    const invitee = makeClient();
    await signUpVerified(invitee, 'invitee@example.test');

    // Invitation validation and creation.
    await expectActionError(
      actions.inviteMember(owner.db, owner.actor(), { email: 'not-an-email', role: 'member', expiresInDays: 7 }),
      'invalid_invitation',
    );
    await expectActionError(
      actions.inviteMember(owner.db, owner.actor(), { email: 'invitee@example.test', role: 'owner', expiresInDays: 7 }),
      'invalid_invitation',
    );

    const invitation = await actions.inviteMember(owner.db, owner.actor(), {
      email: '  Invitee@Example.test ',
      role: 'member',
      expiresInDays: 7,
    });
    expect(invitation.email).toBe('invitee@example.test');
    expect(invitation.role).toBe('member');
    expect(invitation.inviteUrl).toBe(
      `https://arunsringeri318.github.io/My_Family/accept-invite?invitation=${encodeURIComponent(invitation.id)}`,
    );

    // Links are bound to the invited email address; another account cannot use them.
    const wrongUser = makeClient();
    await signUpVerified(wrongUser, 'wrong@example.test');
    await expectActionError(
      actions.acceptInvitation(wrongUser.db, wrongUser.actor(), invitation.id),
      'invitation_not_found',
    );

    const accepted = await actions.acceptInvitation(invitee.db, invitee.actor(), invitation.id);
    expect(accepted.familyId).toBe(family.id);
    expect(await familyMembership(invitee, invitee.actor().uid)).toMatchObject({
      familyId: family.id,
      role: 'member',
      status: 'active',
    });

    // Accepting again is rejected, and active addresses cannot be invited twice.
    await expectActionError(
      actions.acceptInvitation(invitee.db, invitee.actor(), invitation.id),
      'invitation_not_found',
    );
    await expectActionError(
      actions.inviteMember(owner.db, owner.actor(), { email: 'invitee@example.test', role: 'admin', expiresInDays: 7 }),
      'already_active_email',
    );
    await expectActionError(
      actions.revokeInvitation(owner.db, owner.actor(), family.id, invitation.id),
      'cannot_revoke_accepted',
    );

    // Plain members cannot manage anyone.
    await expectActionError(
      actions.manageFamilyUser(invitee.db, invitee.actor(), {
        action: 'set_role',
        familyId: family.id,
        targetUserId: owner.actor().uid,
        role: 'member',
      }),
      'forbidden',
    );

    // Owner promotes the invitee to Admin.
    await actions.manageFamilyUser(owner.db, owner.actor(), {
      action: 'set_role',
      familyId: family.id,
      targetUserId: invitee.actor().uid,
      role: 'admin',
    });
    expect(await familyMembership(invitee, invitee.actor().uid)).toMatchObject({ role: 'admin' });

    // The new Admin can invite, but cannot change the Owner.
    const secondInvite = await actions.inviteMember(invitee.db, invitee.actor(), {
      email: 'second@example.test',
      role: 'member',
      expiresInDays: 3,
    });
    expect(typeof secondInvite.id).toBe('string');
    await expectActionError(
      actions.manageFamilyUser(invitee.db, invitee.actor(), {
        action: 'set_role',
        familyId: family.id,
        targetUserId: owner.actor().uid,
        role: 'member',
      }),
      'cannot_modify_owner',
    );

    // Pausing the Admin immediately blocks both actions and Firestore reads.
    await actions.manageFamilyUser(owner.db, owner.actor(), {
      action: 'set_status',
      familyId: family.id,
      targetUserId: invitee.actor().uid,
      status: 'disabled',
    });
    await expectActionError(
      actions.acceptInvitation(invitee.db, invitee.actor(), 'nonexistentInvitation'),
      'invitation_not_found',
    );
    await expect(getDoc(doc(invitee.db, 'families', family.id))).rejects.toMatchObject({
      code: 'permission-denied',
    });
    await expect(getDoc(doc(invitee.db, 'familyUsers', invitee.actor().uid))).resolves.toMatchObject({});

    // A paused account cannot act as a manager until restored.
    await expectActionError(
      actions.manageFamilyUser(invitee.db, invitee.actor(), {
        action: 'set_role',
        familyId: family.id,
        targetUserId: owner.actor().uid,
        role: 'member',
      }),
      'forbidden',
    );
    await actions.manageFamilyUser(owner.db, owner.actor(), {
      action: 'set_status',
      familyId: family.id,
      targetUserId: invitee.actor().uid,
      status: 'active',
    });
    await expect(getDoc(doc(invitee.db, 'families', family.id))).resolves.toMatchObject({});

    // Removing an account requires a fresh invitation to return.
    await actions.manageFamilyUser(owner.db, owner.actor(), {
      action: 'set_status',
      familyId: family.id,
      targetUserId: invitee.actor().uid,
      status: 'removed',
    });
    await expectActionError(
      actions.manageFamilyUser(owner.db, owner.actor(), {
        action: 'set_status',
        familyId: family.id,
        targetUserId: invitee.actor().uid,
        status: 'active',
      }),
      'removed_member_requires_invite',
    );

    const reinvite = await actions.inviteMember(owner.db, owner.actor(), {
      email: 'invitee@example.test',
      role: 'member',
      expiresInDays: 7,
    });
    await actions.acceptInvitation(invitee.db, invitee.actor(), reinvite.id);
    expect(await familyMembership(invitee, invitee.actor().uid)).toMatchObject({
      role: 'member',
      status: 'active',
    });

    // Ownership transfer: owner -> invitee, old owner becomes Admin.
    await actions.manageFamilyUser(owner.db, owner.actor(), {
      action: 'transfer_ownership',
      familyId: family.id,
      targetUserId: invitee.actor().uid,
    });
    expect(await familyMembership(invitee, invitee.actor().uid)).toMatchObject({
      role: 'owner',
      status: 'active',
    });
    expect(await familyMembership(owner, owner.actor().uid)).toMatchObject({
      role: 'admin',
      status: 'active',
    });

    await expectActionError(
      actions.manageFamilyUser(owner.db, owner.actor(), {
        action: 'transfer_ownership',
        familyId: family.id,
        targetUserId: owner.actor().uid,
      }),
      'forbidden',
    );

    // Revoking a pending invitation invalidates its link.
    const pending = await actions.inviteMember(invitee.db, invitee.actor(), {
      email: 'pending@example.test',
      role: 'member',
      expiresInDays: 1,
    });
    await actions.revokeInvitation(invitee.db, invitee.actor(), family.id, pending.id);
    const pendingUser = makeClient();
    await signUpVerified(pendingUser, 'pending@example.test');
    await expectActionError(
      actions.acceptInvitation(pendingUser.db, pendingUser.actor(), pending.id),
      'invitation_not_found',
    );

    // Unknown actions and bad payloads are rejected safely.
    await expectActionError(
      actions.manageFamilyUser(invitee.db, invitee.actor(), {
        action: 'delete_everything',
        familyId: family.id,
        targetUserId: owner.actor().uid,
      } as unknown as Parameters<typeof actions.manageFamilyUser>[2]),
      'invalid_action',
    );
    await expectActionError(
      actions.manageFamilyUser(invitee.db, invitee.actor(), {
        action: 'set_role',
        familyId: family.id,
        targetUserId: owner.actor().uid,
        role: 'owner',
      }),
      'invalid_role',
    );
    await expectActionError(
      actions.manageFamilyUser(invitee.db, invitee.actor(), {
        action: 'set_role',
        familyId: 'bad/id',
        targetUserId: owner.actor().uid,
        role: 'member',
      }),
      'invalid_request',
    );
  });
});

describe('joining and adding across families', () => {
  it('lets a logged-in member switch families by invitation and lets a manager list and add any logged-in account', async () => {
    const ownerA = makeClient();
    await signUpVerified(ownerA, 'owner-a@example.test');
    await actions.ensureUserProfile(ownerA.db, ownerA.actor(), 'Owner A');
    const familyA = await actions.bootstrapFamily(ownerA.db, ownerA.actor(), 'Family A');

    const ownerB = makeClient();
    await signUpVerified(ownerB, 'owner-b@example.test');
    await actions.ensureUserProfile(ownerB.db, ownerB.actor(), 'Owner B');
    const familyB = await actions.bootstrapFamily(ownerB.db, ownerB.actor(), 'Family B');

    const traveler = makeClient();
    await signUpVerified(traveler, 'traveler@example.test');
    await actions.ensureUserProfile(traveler.db, traveler.actor(), 'Traveler');

    // The traveler first joins Family A by invitation.
    const inviteA = await actions.inviteMember(ownerA.db, ownerA.actor(), {
      email: 'traveler@example.test',
      role: 'member',
      expiresInDays: 7,
    });
    await actions.acceptInvitation(traveler.db, traveler.actor(), inviteA.id);

    // Owner B can list every registered login, including people who signed up
    // separately or joined another family by invitation.
    const registered = await getDocs(collection(ownerB.db, 'users'));
    expect(registered.docs.map((entry) => entry.data().email).sort()).toEqual([
      'owner-a@example.test',
      'owner-b@example.test',
      'traveler@example.test',
    ]);

    // Owner B adds the traveler directly; their active family moves to B and
    // Family A stops being readable for them.
    const direct = await actions.addUserToFamily(ownerB.db, ownerB.actor(), {
      familyId: familyB.id,
      targetUserId: traveler.actor().uid,
      role: 'member',
    });
    expect(direct).toMatchObject({ movedFromFamily: true, role: 'member' });
    expect(await familyMembership(traveler, traveler.actor().uid)).toMatchObject({
      familyId: familyB.id,
      role: 'member',
      status: 'active',
    });
    await expect(getDoc(doc(traveler.db, 'families', familyA.id))).rejects.toMatchObject({
      code: 'permission-denied',
    });

    // The traveler, already active in Family B, accepts a fresh invitation to
    // Family A and switches back without creating a new login.
    const inviteBack = await actions.inviteMember(ownerA.db, ownerA.actor(), {
      email: 'traveler@example.test',
      role: 'admin',
      expiresInDays: 7,
    });
    const switched = await actions.acceptInvitation(traveler.db, traveler.actor(), inviteBack.id);
    expect(switched.familyId).toBe(familyA.id);
    expect(await familyMembership(traveler, traveler.actor().uid)).toMatchObject({
      familyId: familyA.id,
      role: 'admin',
      status: 'active',
    });
    const directoryA = await getDocs(collection(ownerA.db, 'families', familyA.id, 'directory'));
    expect(directoryA.docs.map((entry) => entry.id)).toContain(traveler.actor().uid);
    const directoryB = await getDocs(collection(ownerB.db, 'families', familyB.id, 'directory'));
    expect(directoryB.docs.map((entry) => entry.id)).not.toContain(traveler.actor().uid);

    // The Owner of another family can also be added directly; Owner B moves
    // into Family A and loses access to Family B.
    const addedOwner = await actions.addUserToFamily(ownerA.db, ownerA.actor(), {
      familyId: familyA.id,
      targetUserId: ownerB.actor().uid,
    });
    expect(addedOwner).toMatchObject({
      movedFromFamily: true,
      role: 'member',
      wasOwnerOfPreviousFamily: true,
    });
    expect(await familyMembership(ownerB, ownerB.actor().uid)).toMatchObject({
      familyId: familyA.id,
      role: 'member',
      status: 'active',
    });
    await expect(getDoc(doc(ownerB.db, 'families', familyB.id))).rejects.toMatchObject({
      code: 'permission-denied',
    });
  });
});

describe('Stage 2 family data flows', () => {
  it('lets an active member create profiles, relationships, events, reminders and growth entries under the rules', async () => {
    const owner = makeClient();
    await signUpVerified(owner, 'owner@example.test');
    const family = await actions.bootstrapFamily(owner.db, owner.actor(), 'Our Family');
    const uid = owner.actor().uid;

    const profileRef = await addDoc(collection(owner.db, 'families', family.id, 'members'), {
      familyId: family.id,
      fullName: 'Asha Rao',
      bloodGroup: 'O+',
      gender: 'female',
      dateOfBirth: '1990-05-12',
      anniversaryDate: '2015-11-20',
      nakshatra: 'Rohini',
      raashi: 'Vrishabha (Taurus)',
      qualification: 'B.E.',
      phone: null,
      email: null,
      address: null,
      location: null,
      aadhaar: null,
      pan: null,
      passportNumber: null,
      drivingLicence: null,
      voterId: null,
      notes: null,
      photoDataUrl: 'data:image/jpeg;base64,AAAA',
      customFields: [{ label: 'Gotra', value: 'Kashyapa' }],
      createdBy: uid,
      updatedBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const childRef = await addDoc(collection(owner.db, 'families', family.id, 'members'), {
      familyId: family.id,
      fullName: 'Ravi Rao',
      dateOfBirth: '2015-08-20',
      phone: null,
      email: null,
      address: null,
      notes: null,
      createdBy: uid,
      updatedBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await addDoc(collection(owner.db, 'families', family.id, 'relationships'), {
      familyId: family.id,
      fromMemberId: profileRef.id,
      toMemberId: childRef.id,
      type: 'parent',
      createdBy: uid,
      createdAt: serverTimestamp(),
    });
    await addDoc(collection(owner.db, 'families', family.id, 'events'), {
      familyId: family.id,
      title: 'Wedding anniversary',
      date: '2015-11-20',
      type: 'anniversary',
      recurring: true,
      notes: null,
      createdBy: uid,
      updatedBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const reminderRef = await addDoc(collection(owner.db, 'families', family.id, 'reminders'), {
      familyId: family.id,
      title: 'Grandpa’s check-up',
      date: '2027-01-15',
      time: '09:30',
      notes: null,
      done: false,
      createdBy: uid,
      updatedBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await updateDoc(reminderRef, { done: true, updatedBy: uid, updatedAt: serverTimestamp() });

    const growthRef = await addDoc(collection(owner.db, 'families', family.id, 'growthEntries'), {
      familyId: family.id,
      infantName: 'Aarav',
      date: '2026-12-01',
      weightKg: 4.25,
      heightCm: 54.5,
      customFields: [{ label: 'Head circumference', value: '38 cm' }],
      notes: null,
      createdBy: uid,
      updatedBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await updateDoc(growthRef, { weightKg: 4.5, updatedBy: uid, updatedAt: serverTimestamp() });

    const [membersSnap, relationshipsSnap, eventsSnap, remindersSnap, growthSnap] = await Promise.all([
      getDocs(collection(owner.db, 'families', family.id, 'members')),
      getDocs(collection(owner.db, 'families', family.id, 'relationships')),
      getDocs(collection(owner.db, 'families', family.id, 'events')),
      getDocs(collection(owner.db, 'families', family.id, 'reminders')),
      getDocs(collection(owner.db, 'families', family.id, 'growthEntries')),
    ]);
    expect(membersSnap.size).toBe(2);
    expect(relationshipsSnap.size).toBe(1);
    expect(eventsSnap.size).toBe(1);
    expect(remindersSnap.size).toBe(1);
    expect(growthSnap.size).toBe(1);
    expect((await getDoc(profileRef)).data()?.fullName).toBe('Asha Rao');
    expect((await getDoc(profileRef)).data()?.bloodGroup).toBe('O+');
    expect((await getDoc(profileRef)).data()?.nakshatra).toBe('Rohini');
    expect((await getDoc(profileRef)).data()?.customFields).toEqual([{ label: 'Gotra', value: 'Kashyapa' }]);
    expect((await getDoc(reminderRef)).data()?.done).toBe(true);
    expect((await getDoc(growthRef)).data()?.weightKg).toBe(4.5);
    expect((await getDoc(growthRef)).data()?.customFields).toEqual([{ label: 'Head circumference', value: '38 cm' }]);

    // Unknown collections remain denied.
    await expect(
      addDoc(collection(owner.db, 'families', family.id, 'unknown'), { a: 1 }),
    ).rejects.toMatchObject({ code: 'permission-denied' });
  });
});
