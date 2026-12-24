/**
 * End-to-end tests for the callable Cloud Functions and the browser flows they
 * back. They run against the Firebase Auth, Firestore and Functions emulators
 * using the demo project `demo-my-family`, so no real credentials are needed.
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
  type User,
} from 'firebase/auth';
import {
  connectFirestoreEmulator,
  doc,
  getDoc,
  getFirestore,
  type Firestore,
} from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable, type Functions } from 'firebase/functions';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const PROJECT_ID = 'demo-my-family';
const REGION = 'asia-south1';
const AUTH_URL = 'http://127.0.0.1:9098';
const FIRESTORE_URL = 'http://127.0.0.1:8181';
const FUNCTIONS_HOST = '127.0.0.1';
const FUNCTIONS_PORT = 5002;
const PASSWORD = 'Family2026';

interface Client {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  functions: Functions;
  call: <T = Record<string, unknown>>(name: string, data?: Record<string, unknown>) => Promise<T>;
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
  const functions = getFunctions(app, REGION);
  connectFunctionsEmulator(functions, FUNCTIONS_HOST, FUNCTIONS_PORT);
  const client: Client = {
    app,
    auth,
    db,
    functions,
    call: async <T,>(name: string, data: Record<string, unknown> = {}) => {
      const result = await httpsCallable<Record<string, unknown>, T>(functions, name)(data);
      return result.data;
    },
  };
  clients.push(client);
  return client;
}

async function signUpVerified(client: Client, email: string): Promise<User> {
  const credential = await createUserWithEmailAndPassword(client.auth, email, PASSWORD);
  const user = credential.user;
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
  return user;
}

async function expectCallableError(promise: Promise<unknown>, code: string): Promise<void> {
  try {
    await promise;
  } catch (error) {
    const details = (error as { details?: { code?: string }; message?: string }).details;
    expect(details?.code, `unexpected error: ${(error as Error).message}`).toBe(code);
    return;
  }
  throw new Error(`Expected callable to fail with ${code}`);
}

async function clearEmulators(): Promise<void> {
  await fetch(`${FIRESTORE_URL}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`, {
    method: 'DELETE',
  });
  await fetch(`${AUTH_URL}/emulator/v1/projects/${PROJECT_ID}/accounts`, { method: 'DELETE' });
}

async function familyMembership(
  client: Client,
  uid: string,
): Promise<Record<string, unknown> | null> {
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
    const user = await createUserWithEmailAndPassword(owner.auth, 'owner@example.test', PASSWORD);

    await expectCallableError(owner.call('bootstrapFamily', { familyName: 'Our Family' }), 'email_not_verified');

    await sendEmailVerification(user.user);
    const codes = (await (
      await fetch(`${AUTH_URL}/emulator/v1/projects/${PROJECT_ID}/oobCodes`)
    ).json()) as { oobCodes: Array<{ email: string; oobCode: string; requestType: string }> };
    const code = codes.oobCodes.find(
      (entry) => entry.email === 'owner@example.test' && entry.requestType === 'VERIFY_EMAIL',
    );
    await applyActionCode(owner.auth, code?.oobCode as string);
    await reload(user.user);
    await user.user.getIdToken(true);

    await expectCallableError(owner.call('bootstrapFamily', { familyName: '   ' }), 'family_name_invalid');

    const family = await owner.call<{ id: string; name: string; currencyCode: string; adultAgeThreshold: number }>(
      'bootstrapFamily',
      { familyName: '  Our   Family  ' },
    );
    expect(family.name).toBe('Our Family');
    expect(family.currencyCode).toBe('INR');
    expect(family.adultAgeThreshold).toBe(18);

    const membership = await familyMembership(owner, user.user.uid);
    expect(membership).toMatchObject({
      familyId: family.id,
      role: 'owner',
      status: 'active',
    });

    // The browser client can now read its own membership and the family document.
    const ownMembership = await getDoc(doc(owner.db, 'familyUsers', user.user.uid));
    expect(ownMembership.exists()).toBe(true);
    const familyDoc = await getDoc(doc(owner.db, 'families', family.id));
    expect(familyDoc.exists()).toBe(true);
    expect(familyDoc.data()?.name).toBe('Our Family');

    await expectCallableError(owner.call('bootstrapFamily', { familyName: 'Second Family' }), 'already_belongs_to_family');
  });
});

describe('invitations, roles and ownership transfer', () => {
  it('runs the complete access-management lifecycle with server-side authorization', async () => {
    const owner = makeClient();
    const ownerUser = await signUpVerified(owner, 'owner@example.test');
    const family = await owner.call<{ id: string }>('bootstrapFamily', { familyName: 'Our Family' });

    const invitee = makeClient();
    const inviteeUser = await signUpVerified(invitee, 'invitee@example.test');

    // Invitation validation and creation.
    await expectCallableError(
      owner.call('inviteMember', { email: 'not-an-email', role: 'member', expiresInDays: 7 }),
      'invalid_invitation',
    );
    await expectCallableError(
      owner.call('inviteMember', { email: 'invitee@example.test', role: 'owner', expiresInDays: 7 }),
      'invalid_invitation',
    );

    const invitation = await owner.call<{ id: string; email: string; role: string; inviteUrl: string }>(
      'inviteMember',
      { email: '  Invitee@Example.test ', role: 'member', expiresInDays: 7 },
    );
    expect(invitation.email).toBe('invitee@example.test');
    expect(invitation.role).toBe('member');
    // Inside the Functions emulator, links point at the local Vite dev server.
    expect(invitation.inviteUrl).toBe(
      `http://localhost:5173/My_Family/accept-invite?invitation=${encodeURIComponent(invitation.id)}`,
    );

    // The invitee can read the invitation list only if they are a manager, which
    // they are not yet; rules tests cover that. The callable enforces the email binding.
    const wrongUser = makeClient();
    await signUpVerified(wrongUser, 'wrong@example.test');
    await expectCallableError(
      wrongUser.call('acceptInvitation', { invitationId: invitation.id }),
      'invitation_not_found',
    );

    const accepted = await invitee.call<{ familyId: string }>('acceptInvitation', { invitationId: invitation.id });
    expect(accepted.familyId).toBe(family.id);
    expect(await familyMembership(invitee, inviteeUser.uid)).toMatchObject({
      familyId: family.id,
      role: 'member',
      status: 'active',
    });

    // Accepting again is rejected, and active addresses cannot be invited twice.
    await expectCallableError(invitee.call('acceptInvitation', { invitationId: invitation.id }), 'invitation_not_found');
    await expectCallableError(
      owner.call('inviteMember', { email: 'invitee@example.test', role: 'admin', expiresInDays: 7 }),
      'already_active_email',
    );
    await expectCallableError(
      owner.call('revokeInvitation', { familyId: family.id, invitationId: invitation.id }),
      'cannot_revoke_accepted',
    );

    // Plain members cannot manage anyone.
    await expectCallableError(
      invitee.call('manageFamilyUser', {
        action: 'set_role',
        familyId: family.id,
        targetUserId: ownerUser.uid,
        role: 'member',
      }),
      'forbidden',
    );

    // Owner promotes the invitee to Admin.
    await owner.call('manageFamilyUser', {
      action: 'set_role',
      familyId: family.id,
      targetUserId: inviteeUser.uid,
      role: 'admin',
    });
    expect(await familyMembership(invitee, inviteeUser.uid)).toMatchObject({ role: 'admin' });

    // The new Admin can invite, but cannot change the Owner.
    const secondInvite = await invitee.call<{ id: string }>('inviteMember', {
      email: 'second@example.test',
      role: 'member',
      expiresInDays: 3,
    });
    expect(typeof secondInvite.id).toBe('string');
    await expectCallableError(
      invitee.call('manageFamilyUser', {
        action: 'set_role',
        familyId: family.id,
        targetUserId: ownerUser.uid,
        role: 'member',
      }),
      'cannot_modify_owner',
    );

    // Pausing the Admin immediately blocks both callable access and Firestore reads.
    await owner.call('manageFamilyUser', {
      action: 'set_status',
      familyId: family.id,
      targetUserId: inviteeUser.uid,
      status: 'disabled',
    });
    await expectCallableError(
      invitee.call('acceptInvitation', { invitationId: 'nonexistentInvitation' }),
      'invitation_not_found',
    );
    await expect(getDoc(doc(invitee.db, 'families', family.id))).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(getDoc(doc(invitee.db, 'familyUsers', inviteeUser.uid))).resolves.toMatchObject({});

    // A paused account cannot act as a manager until restored.
    await expectCallableError(
      invitee.call('manageFamilyUser', {
        action: 'set_role',
        familyId: family.id,
        targetUserId: ownerUser.uid,
        role: 'member',
      }),
      'forbidden',
    );
    await owner.call('manageFamilyUser', {
      action: 'set_status',
      familyId: family.id,
      targetUserId: inviteeUser.uid,
      status: 'active',
    });
    await expect(getDoc(doc(invitee.db, 'families', family.id))).resolves.toMatchObject({});

    // Removing an account requires a fresh invitation to return.
    await owner.call('manageFamilyUser', {
      action: 'set_status',
      familyId: family.id,
      targetUserId: inviteeUser.uid,
      status: 'removed',
    });
    await expectCallableError(
      owner.call('manageFamilyUser', {
        action: 'set_status',
        familyId: family.id,
        targetUserId: inviteeUser.uid,
        status: 'active',
      }),
      'removed_member_requires_invite',
    );

    const reinvite = await owner.call<{ id: string }>('inviteMember', {
      email: 'invitee@example.test',
      role: 'member',
      expiresInDays: 7,
    });
    await invitee.call('acceptInvitation', { invitationId: reinvite.id });
    expect(await familyMembership(invitee, inviteeUser.uid)).toMatchObject({ role: 'member', status: 'active' });

    // Ownership transfer: owner -> invitee, old owner becomes Admin.
    await owner.call('manageFamilyUser', {
      action: 'transfer_ownership',
      familyId: family.id,
      targetUserId: inviteeUser.uid,
    });
    expect(await familyMembership(invitee, inviteeUser.uid)).toMatchObject({ role: 'owner', status: 'active' });
    expect(await familyMembership(owner, ownerUser.uid)).toMatchObject({ role: 'admin', status: 'active' });

    await expectCallableError(
      owner.call('manageFamilyUser', {
        action: 'transfer_ownership',
        familyId: family.id,
        targetUserId: ownerUser.uid,
      }),
      'forbidden',
    );

    // Revoking a pending invitation invalidates its link.
    const pending = await invitee.call<{ id: string }>('inviteMember', {
      email: 'pending@example.test',
      role: 'member',
      expiresInDays: 1,
    });
    await invitee.call('revokeInvitation', { familyId: family.id, invitationId: pending.id });
    const pendingUser = makeClient();
    await signUpVerified(pendingUser, 'pending@example.test');
    await expectCallableError(
      pendingUser.call('acceptInvitation', { invitationId: pending.id }),
      'invitation_not_found',
    );

    // Unknown actions and bad payloads are rejected safely.
    await expectCallableError(
      invitee.call('manageFamilyUser', { action: 'delete_everything', familyId: family.id, targetUserId: ownerUser.uid }),
      'invalid_action',
    );
    await expectCallableError(
      invitee.call('manageFamilyUser', { action: 'set_role', familyId: family.id, targetUserId: ownerUser.uid, role: 'owner' }),
      'invalid_role',
    );
    await expectCallableError(
      invitee.call('manageFamilyUser', { action: 'set_role', familyId: 'bad/id', targetUserId: ownerUser.uid, role: 'member' }),
      'invalid_request',
    );
  });
});
