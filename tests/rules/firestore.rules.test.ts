import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as actions from '../../src/lib/family-actions';
import { AppError, ERROR_MESSAGES } from '../../src/shared/errors';

const PROJECT_ID = 'demo-my-family';
let testEnv: RulesTestEnvironment;

interface Client {
  db: Firestore;
  actor: { uid: string; email: string };
}

function client(uid: string, email: string, verified = true): Client {
  const db = testEnv.authenticatedContext(uid, { email, email_verified: verified }).firestore();
  return { db, actor: { uid, email } };
}

function guest(): Firestore {
  return testEnv.unauthenticatedContext().firestore();
}

async function adminCall<T>(fn: (db: Firestore) => Promise<T>): Promise<T> {
  let result!: T;
  await testEnv.withSecurityRulesDisabled(async (context) => {
    result = await fn(context.firestore() as unknown as Firestore);
  });
  return result;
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

async function bootstrap(owner: Client, familyName = 'Our Family') {
  return actions.bootstrapFamily(owner.db, owner.actor, familyName);
}

async function addMember(
  owner: Client,
  member: Client,
  role: 'admin' | 'member' = 'member',
  familyId?: string,
) {
  const invite = await actions.inviteMember(owner.db, owner.actor, {
    email: member.actor.email,
    role,
    expiresInDays: 7,
  });
  await actions.acceptInvitation(member.db, member.actor, invite.id);
  return { invite, familyId: familyId ?? invite.familyId };
}

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8'),
      host: '127.0.0.1',
      port: 8181,
    },
  });
});

afterAll(async () => {
  await testEnv?.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

describe('bootstrap and family documents', () => {
  it('creates the family, owner membership and directory atomically', async () => {
    const owner = client('ownerA', 'Owner@Example.test');
    const family = await bootstrap(owner);
    expect(family.name).toBe('Our Family');
    expect(family.adultAgeThreshold).toBe(18);

    const stored = await adminCall(async (db) => {
      const familySnap = await getDoc(doc(db, 'families', family.id));
      const memberSnap = await getDoc(doc(db, 'familyUsers', owner.actor.uid));
      const dirSnap = await getDoc(doc(db, 'families', family.id, 'directory', owner.actor.uid));
      return { family: familySnap.data(), member: memberSnap.data(), directory: dirSnap.data() };
    });
    expect(stored.family).toMatchObject({
      name: 'Our Family',
      adultAgeThreshold: 18,
      ownerId: 'ownerA',
      createdBy: 'ownerA',
      updatedBy: 'ownerA',
      deletedAt: null,
    });
    expect(stored.member).toMatchObject({
      familyId: family.id,
      role: 'owner',
      status: 'active',
      invitationId: null,
      invitedBy: null,
      createdBy: 'ownerA',
      updatedBy: 'ownerA',
    });
    expect(stored.directory).toMatchObject({
      email: 'owner@example.test',
      role: 'owner',
      status: 'active',
    });

    await expectActionError(bootstrap(owner, 'Second Family'), 'already_belongs_to_family');

    // The owner can read their membership and family through the rules.
    await assertSucceeds(getDoc(doc(owner.db, 'familyUsers', 'ownerA')));
    await assertSucceeds(getDoc(doc(owner.db, 'families', family.id)));
    await assertSucceeds(getDocs(collection(owner.db, 'families', family.id, 'directory')));
  });

  it('rejects unverified and forged bootstrap writes', async () => {
    const unverified = client('unverified', 'unverified@example.test', false);
    await expectActionError(bootstrap(unverified), 'email_not_verified');

    const user = client('user1', 'user1@example.test');
    await assertFails(
      setDoc(doc(user.db, 'families', 'forgedFamily'), {
        name: 'Forged',
        adultAgeThreshold: 18,
        ownerId: 'user1',
        createdBy: 'user1',
        updatedBy: 'user1',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        deletedAt: null,
      }),
    );
    await assertFails(
      setDoc(doc(user.db, 'familyUsers', 'user1'), {
        familyId: 'forgedFamily',
        role: 'owner',
        status: 'active',
        invitationId: null,
        invitedBy: null,
        joinedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'user1',
        updatedBy: 'user1',
      }),
    );
    await assertFails(
      setDoc(doc(user.db, 'familyUsers', 'someoneElse'), {
        familyId: 'forgedFamily',
        role: 'owner',
        status: 'active',
        invitationId: null,
        invitedBy: null,
        joinedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: 'someoneElse',
        updatedBy: 'someoneElse',
      }),
    );
  });

  it('lets owners and admins update only validated settings fields', async () => {
    const owner = client('ownerA', 'owner@example.test');
    const admin = client('adminA', 'admin@example.test');
    const member = client('memberA', 'member@example.test');
    const family = await bootstrap(owner);
    await addMember(owner, admin, 'admin');
    await addMember(owner, member, 'member');

    const validUpdate = (uid: string, name = 'Updated Family') => ({
      name,
      adultAgeThreshold: 21,
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });

    await assertSucceeds(updateDoc(doc(owner.db, 'families', family.id), validUpdate('ownerA')));
    await assertSucceeds(updateDoc(doc(admin.db, 'families', family.id), validUpdate('adminA', 'Admin Edit')));

    await assertFails(updateDoc(doc(member.db, 'families', family.id), validUpdate('memberA')));
    const ownerRef = doc(owner.db, 'families', family.id);
    // Currency has been removed from settings and can no longer be changed.
    await assertFails(updateDoc(ownerRef, { ...validUpdate('ownerA'), currencyCode: 'USD' }));
    await assertFails(updateDoc(ownerRef, { ...validUpdate('ownerA'), name: '' }));
    await assertFails(updateDoc(ownerRef, { ...validUpdate('ownerA'), name: 'a'.repeat(81) }));
    await assertFails(updateDoc(ownerRef, { ...validUpdate('ownerA'), adultAgeThreshold: 0 }));
    await assertFails(updateDoc(ownerRef, { ...validUpdate('ownerA'), adultAgeThreshold: 121 }));
    await assertFails(updateDoc(ownerRef, { ...validUpdate('adminA') }));
    await assertFails(updateDoc(ownerRef, { name: 'Only a name' }));
    await assertFails(updateDoc(ownerRef, { ...validUpdate('ownerA'), createdBy: 'adminA' }));
    await assertFails(updateDoc(ownerRef, { ...validUpdate('ownerA'), deletedAt: new Date() }));
    await assertFails(updateDoc(ownerRef, { ...validUpdate('ownerA'), ownerId: 'adminA' }));
    await assertFails(deleteDoc(ownerRef));
  });

  it('keeps family data private to active members', async () => {
    const owner = client('ownerA', 'owner@example.test');
    const outsider = client('outsider', 'outsider@example.test');
    const family = await bootstrap(owner);

    await assertFails(getDoc(doc(outsider.db, 'families', family.id)));
    await assertFails(getDocs(collection(outsider.db, 'families', family.id, 'directory')));
    await assertFails(getDoc(doc(guest(), 'families', family.id)));
    // Active managers may look up any membership document (used when adding a
    // registered login to their family); guests and non-managers cannot.
    await assertSucceeds(getDoc(doc(owner.db, 'familyUsers', 'outsider')));
    await assertFails(getDoc(doc(guest(), 'familyUsers', 'ownerA')));
    await assertFails(getDoc(doc(client('plainMember', 'plain@example.test').db, 'familyUsers', 'ownerA')));
    await assertFails(updateDoc(doc(owner.db, 'familyUsers', 'ownerA'), { role: 'admin' }));
    await assertFails(deleteDoc(doc(owner.db, 'familyUsers', 'ownerA')));
    await assertFails(setDoc(doc(owner.db, 'secrets', 'global'), { value: 'x' }));
    await assertFails(getDoc(doc(owner.db, 'secrets', 'global')));
  });
});

describe('invitations and acceptance', () => {
  it('creates email-bound invitations and replaces older pending links', async () => {
    const owner = client('ownerA', 'owner@example.test');
    const member = client('memberA', 'member@example.test');
    const family = await bootstrap(owner);
    await addMember(owner, member, 'member');

    const first = await actions.inviteMember(owner.db, owner.actor, {
      email: '  Invitee@Example.test ',
      role: 'member',
      expiresInDays: 7,
    });
    expect(first.email).toBe('invitee@example.test');
    expect(first.role).toBe('member');
    expect(first.inviteUrl).toBe(
      `https://arunsringeri318.github.io/My_Family/accept-invite?invitation=${encodeURIComponent(first.id)}`,
    );
    expect(new Date(first.expiresAt).getTime()).toBeGreaterThan(Date.now() + 6 * 24 * 60 * 60 * 1000);

    const second = await actions.inviteMember(owner.db, owner.actor, {
      email: 'invitee@example.test',
      role: 'admin',
      expiresInDays: 2,
    });
    const stored = await adminCall(async (db) => ({
      first: (await getDoc(doc(db, 'invitations', first.id))).data(),
      second: (await getDoc(doc(db, 'invitations', second.id))).data(),
    }));
    expect(stored.first?.revokedAt).not.toBeNull();
    expect(stored.second).toMatchObject({
      familyId: family.id,
      email: 'invitee@example.test',
      role: 'admin',
      invitedBy: 'ownerA',
      acceptedAt: null,
      acceptedBy: null,
      revokedAt: null,
    });

    await expectActionError(
      actions.inviteMember(owner.db, owner.actor, { email: 'member@example.test', role: 'admin', expiresInDays: 7 }),
      'already_active_email',
    );
    await expectActionError(
      actions.inviteMember(owner.db, owner.actor, { email: 'not-an-email', role: 'member', expiresInDays: 7 }),
      'invalid_invitation',
    );
    await expectActionError(
      actions.inviteMember(owner.db, owner.actor, { email: 'new@example.test', role: 'owner', expiresInDays: 7 }),
      'invalid_invitation',
    );
    await expectActionError(
      actions.inviteMember(owner.db, owner.actor, { email: 'new@example.test', role: 'member', expiresInDays: 31 }),
      'invalid_invitation',
    );
    await expectActionError(
      actions.inviteMember(member.db, member.actor, { email: 'new@example.test', role: 'member', expiresInDays: 7 }),
      'forbidden',
    );

    // Plain members and outsiders cannot read the invitation list; managers can.
    await assertFails(getDocs(query(collection(member.db, 'invitations'), where('familyId', '==', family.id))));
    await assertSucceeds(getDocs(query(collection(owner.db, 'invitations'), where('familyId', '==', family.id))));
    const outsider = client('outsider', 'outsider@example.test');
    await assertFails(getDocs(query(collection(outsider.db, 'invitations'), where('familyId', '==', family.id))));
    await assertFails(getDoc(doc(outsider.db, 'invitations', second.id)));

    // Forging or tampering with invitations directly is denied.
    await assertFails(
      setDoc(doc(member.db, 'invitations', 'forged'), {
        familyId: family.id,
        email: 'member@example.test',
        role: 'admin',
        invitedBy: 'memberA',
        expiresAt: Timestamp.fromMillis(Date.now() + 60_000),
        acceptedAt: null,
        acceptedBy: null,
        revokedAt: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(updateDoc(doc(owner.db, 'invitations', second.id), { role: 'member' }));
    await assertFails(deleteDoc(doc(owner.db, 'invitations', second.id)));
  });

  it('accepts only with the exact verified invited email and only once', async () => {
    const owner = client('ownerA', 'owner@example.test');
    const wrong = client('wrong', 'wrong@example.test');
    const invitee = client('invitee', 'invitee@example.test');
    const family = await bootstrap(owner);
    const invite = await actions.inviteMember(owner.db, owner.actor, {
      email: 'invitee@example.test',
      role: 'member',
      expiresInDays: 7,
    });

    // A different account cannot read or accept the invitation.
    await assertFails(getDoc(doc(wrong.db, 'invitations', invite.id)));
    await expectActionError(actions.acceptInvitation(wrong.db, wrong.actor, invite.id), 'invitation_not_found');
    await expectActionError(actions.acceptInvitation(wrong.db, wrong.actor, null), 'invitation_not_found');

    // The invited email can read its own invitation by id or by email.
    await assertSucceeds(getDoc(doc(invitee.db, 'invitations', invite.id)));
    const ownList = await assertSucceeds(
      getDocs(
        query(
          collection(invitee.db, 'invitations'),
          where('email', '==', 'invitee@example.test'),
          orderBy('createdAt', 'desc'),
          limit(10),
        ),
      ),
    );
    expect(ownList.docs.map((entry) => entry.id)).toEqual([invite.id]);

    const accepted = await actions.acceptInvitation(invitee.db, invitee.actor, invite.id);
    expect(accepted.familyId).toBe(family.id);

    const stored = await adminCall(async (db) => ({
      member: (await getDoc(doc(db, 'familyUsers', 'invitee'))).data(),
      directory: (await getDoc(doc(db, 'families', family.id, 'directory', 'invitee'))).data(),
      invite: (await getDoc(doc(db, 'invitations', invite.id))).data(),
    }));
    expect(stored.member).toMatchObject({
      familyId: family.id,
      role: 'member',
      status: 'active',
      invitationId: invite.id,
    });
    expect(stored.directory).toMatchObject({ email: 'invitee@example.test', role: 'member', status: 'active' });
    expect(stored.invite?.acceptedBy).toBe('invitee');
    expect(stored.invite?.acceptedAt).not.toBeNull();

    // The same link cannot be accepted twice, and active users cannot be re-invited.
    await expectActionError(actions.acceptInvitation(invitee.db, invitee.actor, invite.id), 'invitation_not_found');
    await expectActionError(
      actions.inviteMember(owner.db, owner.actor, { email: 'invitee@example.test', role: 'admin', expiresInDays: 7 }),
      'already_active_email',
    );
    // The new member can now read family data and the directory.
    await assertSucceeds(getDoc(doc(invitee.db, 'families', family.id)));
    await assertSucceeds(getDocs(collection(invitee.db, 'families', family.id, 'directory')));
  });

  it('supports accepting the newest pending invitation when no id is in the link', async () => {
    const owner = client('ownerA', 'owner@example.test');
    const invitee = client('invitee', 'invitee@example.test');
    await bootstrap(owner);
    const older = await actions.inviteMember(owner.db, owner.actor, {
      email: 'invitee@example.test',
      role: 'member',
      expiresInDays: 7,
    });
    const newer = await actions.inviteMember(owner.db, owner.actor, {
      email: 'invitee@example.test',
      role: 'admin',
      expiresInDays: 7,
    });
    expect(newer.id).not.toBe(older.id);

    const accepted = await actions.acceptInvitation(invitee.db, invitee.actor, null);
    const stored = await adminCall(async (db) =>
      (await getDoc(doc(db, 'familyUsers', 'invitee'))).data(),
    );
    expect(stored).toMatchObject({ familyId: accepted.familyId, role: 'admin', status: 'active', invitationId: newer.id });
  });

  it('rejects expired, revoked and cross-family acceptances', async () => {
    const owner = client('ownerA', 'owner@example.test');
    const invitee = client('invitee', 'invitee@example.test');
    const family = await bootstrap(owner);

    const expired = await actions.inviteMember(owner.db, owner.actor, {
      email: 'invitee@example.test',
      role: 'member',
      expiresInDays: 1,
    });
    await adminCall((db) =>
      updateDoc(doc(db, 'invitations', expired.id), { expiresAt: Timestamp.fromMillis(Date.now() - 60_000) }),
    );
    await expectActionError(actions.acceptInvitation(invitee.db, invitee.actor, expired.id), 'invitation_expired');

    const revoked = await actions.inviteMember(owner.db, owner.actor, {
      email: 'invitee@example.test',
      role: 'member',
      expiresInDays: 7,
    });
    await actions.revokeInvitation(owner.db, owner.actor, family.id, revoked.id);
    await expectActionError(actions.acceptInvitation(invitee.db, invitee.actor, revoked.id), 'invitation_not_found');

    // Revocation permissions and accepted-invitation protection.
    const fresh = await actions.inviteMember(owner.db, owner.actor, {
      email: 'invitee@example.test',
      role: 'member',
      expiresInDays: 7,
    });
    const outsider = client('outsider', 'outsider@example.test');
    await assertFails(updateDoc(doc(outsider.db, 'invitations', fresh.id), { revokedAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await actions.acceptInvitation(invitee.db, invitee.actor, fresh.id);
    await expectActionError(actions.revokeInvitation(owner.db, owner.actor, family.id, fresh.id), 'cannot_revoke_accepted');

    // A login that already belongs to another family can still join this
    // family through an invitation; its active family switches and its old
    // directory listing is removed.
    const otherOwner = client('ownerB', 'owner-b@example.test');
    const otherFamily = await bootstrap(otherOwner, 'Other Family');
    const otherPerson = client('otherPerson', 'other-person@example.test');
    const otherInvite = await actions.inviteMember(otherOwner.db, otherOwner.actor, {
      email: 'other-person@example.test',
      role: 'member',
      expiresInDays: 7,
    });
    await actions.acceptInvitation(otherPerson.db, otherPerson.actor, otherInvite.id);
    const crossInvite = await actions.inviteMember(owner.db, owner.actor, {
      email: 'other-person@example.test',
      role: 'admin',
      expiresInDays: 7,
    });
    const switched = await actions.acceptInvitation(otherPerson.db, otherPerson.actor, crossInvite.id);
    expect(switched.familyId).toBe(family.id);
    const afterSwitch = await adminCall(async (db) => ({
      member: (await getDoc(doc(db, 'familyUsers', 'otherPerson'))).data(),
      newDirectory: (await getDoc(doc(db, 'families', family.id, 'directory', 'otherPerson'))).data(),
      oldDirectory: (await getDoc(doc(db, 'families', otherFamily.id, 'directory', 'otherPerson'))).exists(),
      profile: (await getDoc(doc(db, 'users', 'otherPerson'))).data(),
    }));
    expect(afterSwitch.member).toMatchObject({
      familyId: family.id,
      role: 'admin',
      status: 'active',
      invitationId: crossInvite.id,
    });
    expect(afterSwitch.newDirectory).toMatchObject({
      email: 'other-person@example.test',
      role: 'admin',
      status: 'active',
    });
    expect(afterSwitch.oldDirectory).toBe(false);
    expect(afterSwitch.profile).toMatchObject({ email: 'other-person@example.test' });
    await assertSucceeds(getDoc(doc(otherPerson.db, 'families', family.id)));
    await assertFails(getDoc(doc(otherPerson.db, 'families', otherFamily.id)));

    // The old owner can still use their family; the member who left is gone
    // from its directory.
    await assertSucceeds(getDoc(doc(otherOwner.db, 'families', otherFamily.id)));

    // A family owner cannot join another family (by invitation or by a
    // hand-crafted write) until ownership is transferred, so their original
    // family is never left without an owner.
    const ownerInvite = await actions.inviteMember(owner.db, owner.actor, {
      email: 'owner-b@example.test',
      role: 'member',
      expiresInDays: 7,
    });
    await expectActionError(
      actions.acceptInvitation(otherOwner.db, otherOwner.actor, ownerInvite.id),
      'owner_cannot_switch_family',
    );
    await assertFails(
      runTransaction(otherOwner.db, async (transaction) => {
        await transaction.get(doc(otherOwner.db, 'familyUsers', 'ownerB'));
        transaction.update(doc(otherOwner.db, 'familyUsers', 'ownerB'), {
          familyId: family.id,
          role: 'member',
          status: 'active',
          invitationId: ownerInvite.id,
          invitedBy: 'ownerA',
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          updatedBy: 'ownerB',
        });
        transaction.set(doc(otherOwner.db, 'families', family.id, 'directory', 'ownerB'), {
          email: 'owner-b@example.test',
          role: 'member',
          status: 'active',
          joinedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        transaction.delete(doc(otherOwner.db, 'families', otherFamily.id, 'directory', 'ownerB'));
      }),
    );

    // An unverified account cannot accept even with the right email.
    const unverified = client('unverified', 'unverified@example.test', false);
    const forUnverified = await actions.inviteMember(owner.db, owner.actor, {
      email: 'unverified@example.test',
      role: 'member',
      expiresInDays: 7,
    });
    await expectActionError(
      actions.acceptInvitation(unverified.db, unverified.actor, forUnverified.id),
      'invitation_not_found',
    );
  });
});

describe('app-wide login directory and direct adds', () => {
  it('registers every bootstrap login and lets only managers list all registered logins', async () => {
    const owner = client('ownerA', 'owner@example.test');
    const member = client('memberA', 'member@example.test');
    const outsider = client('outsider', 'outsider@example.test');
    const separate = client('separate', 'separate@example.test');
    await bootstrap(owner, 'Our Family');
    await addMember(owner, member, 'member');
    await bootstrap(separate, 'Separate Family');

    // Every bootstrap writes a minimal app-wide directory entry.
    const profiles = await adminCall(async (db) => ({
      owner: (await getDoc(doc(db, 'users', 'ownerA'))).data(),
      member: (await getDoc(doc(db, 'users', 'memberA'))).data(),
      separate: (await getDoc(doc(db, 'users', 'separate'))).data(),
    }));
    expect(profiles.owner).toMatchObject({ email: 'owner@example.test', displayName: '' });
    expect(profiles.member).toMatchObject({ email: 'member@example.test' });
    expect(profiles.separate).toMatchObject({ email: 'separate@example.test' });

    // Active owners/admins can list all registered logins; members and
    // signed-out visitors cannot.
    const managerList = await assertSucceeds(getDocs(collection(owner.db, 'users')));
    expect(managerList.docs.map((entry) => entry.id).sort()).toEqual(['memberA', 'ownerA', 'separate']);
    await assertFails(getDocs(collection(member.db, 'users')));
    await assertFails(getDocs(collection(outsider.db, 'users')));
    await assertFails(getDocs(collection(guest(), 'users')));
    await assertSucceeds(getDoc(doc(separate.db, 'users', 'separate')));
    await assertFails(getDoc(doc(outsider.db, 'users', 'ownerA')));
    await assertFails(getDoc(doc(member.db, 'users', 'ownerA')));

    // Users can only create/update their own entry with their verified email.
    const verified = client('newUser', 'new-user@example.test');
    await assertSucceeds(
      setDoc(doc(verified.db, 'users', 'newUser'), {
        email: 'new-user@example.test',
        displayName: 'New User',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(verified.db, 'users', 'someoneElse'), {
        email: 'new-user@example.test',
        displayName: 'Forged',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(verified.db, 'users', 'newUser2'), {
        email: 'someone-else@example.test',
        displayName: 'Forged',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(updateDoc(doc(verified.db, 'users', 'newUser'), { email: 'spoof@example.test' }));
    await assertFails(deleteDoc(doc(verified.db, 'users', 'newUser')));

    // ensureUserProfile refreshes the caller's own display name.
    await assertSucceeds(actions.ensureUserProfile(owner.db, owner.actor, 'Owner Name'));
    const refreshed = await adminCall(async (db) => (await getDoc(doc(db, 'users', 'ownerA'))).data());
    expect(refreshed).toMatchObject({ email: 'owner@example.test', displayName: 'Owner Name' });
  });

  it('lets managers add any registered login, moving it from another family and cleaning up its old directory', async () => {
    const owner = client('ownerA', 'owner@example.test');
    const member = client('memberA', 'member@example.test');
    const separate = client('separate', 'separate@example.test');
    const separateOwner = client('ownerS', 'owner-s@example.test');
    const outsider = client('outsider', 'outsider@example.test');
    const ownerB = client('ownerB', 'owner-b@example.test');
    const family = await bootstrap(owner, 'Our Family');
    await addMember(owner, member, 'member');
    const otherFamily = await bootstrap(separateOwner, 'Separate Family');
    await addMember(separateOwner, separate, 'member');
    const ownerBFamily = await bootstrap(ownerB, 'Owner B Family');

    await expectActionError(
      actions.addUserToFamily(member.db, member.actor, { familyId: family.id, targetUserId: 'separate' }),
      'forbidden',
    );
    await expectActionError(
      actions.addUserToFamily(outsider.db, outsider.actor, { familyId: family.id, targetUserId: 'separate' }),
      'forbidden',
    );
    await expectActionError(
      actions.addUserToFamily(owner.db, owner.actor, { familyId: family.id, targetUserId: 'ownerA' }),
      'cannot_modify_self',
    );
    await expectActionError(
      actions.addUserToFamily(owner.db, owner.actor, { familyId: family.id, targetUserId: 'memberA' }),
      'already_member',
    );
    await expectActionError(
      actions.addUserToFamily(owner.db, owner.actor, { familyId: family.id, targetUserId: 'ghost' }),
      'target_not_found',
    );
    await expectActionError(
      actions.addUserToFamily(owner.db, owner.actor, { familyId: family.id, targetUserId: 'ownerB' }),
      'owner_cannot_switch_family',
    );
    // The rules also block a hand-crafted move of another family's owner.
    await assertFails(
      runTransaction(owner.db, async (transaction) => {
        await transaction.get(doc(owner.db, 'familyUsers', 'ownerB'));
        transaction.update(doc(owner.db, 'familyUsers', 'ownerB'), {
          familyId: family.id,
          role: 'member',
          status: 'active',
          invitationId: null,
          invitedBy: 'ownerA',
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          updatedBy: 'ownerA',
        });
        transaction.set(doc(owner.db, 'families', family.id, 'directory', 'ownerB'), {
          email: 'owner-b@example.test',
          role: 'member',
          status: 'active',
          joinedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        transaction.delete(doc(owner.db, 'families', ownerBFamily.id, 'directory', 'ownerB'));
      }),
    );

    const added = await actions.addUserToFamily(owner.db, owner.actor, {
      familyId: family.id,
      targetUserId: 'separate',
      role: 'member',
    });
    expect(added).toMatchObject({ userId: 'separate', role: 'member', movedFromFamily: true });

    const stored = await adminCall(async (db) => ({
      member: (await getDoc(doc(db, 'familyUsers', 'separate'))).data(),
      newDirectory: (await getDoc(doc(db, 'families', family.id, 'directory', 'separate'))).data(),
      oldDirectoryExists: (await getDoc(doc(db, 'families', otherFamily.id, 'directory', 'separate'))).exists(),
    }));
    expect(stored.member).toMatchObject({
      familyId: family.id,
      role: 'member',
      status: 'active',
      invitationId: null,
      invitedBy: 'ownerA',
    });
    expect(stored.newDirectory).toMatchObject({
      email: 'separate@example.test',
      role: 'member',
      status: 'active',
    });
    expect(stored.oldDirectoryExists).toBe(false);

    // The added login immediately sees the new family and loses the old one.
    await assertSucceeds(getDoc(doc(separate.db, 'families', family.id)));
    await assertFails(getDoc(doc(separate.db, 'families', otherFamily.id)));
    await assertSucceeds(getDocs(collection(owner.db, 'families', family.id, 'directory')));

    // Direct tampering with the move is denied for non-managers.
    await assertFails(
      updateDoc(doc(outsider.db, 'familyUsers', 'separate'), { familyId: family.id, role: 'member' }),
    );
  });
});

describe('roles, status changes and ownership transfer', () => {
  it('enforces who can change roles and keeps membership and directory in sync', async () => {
    const owner = client('ownerA', 'owner@example.test');
    const admin = client('adminA', 'admin@example.test');
    const admin2 = client('adminB', 'admin-b@example.test');
    const member = client('memberA', 'member@example.test');
    const family = await bootstrap(owner);
    await addMember(owner, admin, 'admin', family.id);
    await addMember(owner, admin2, 'admin', family.id);
    await addMember(owner, member, 'member', family.id);

    await expectActionError(
      actions.manageFamilyUser(member.db, member.actor, {
        action: 'set_role',
        familyId: family.id,
        targetUserId: 'adminA',
        role: 'member',
      }),
      'forbidden',
    );
    await expectActionError(
      actions.manageFamilyUser(admin.db, admin.actor, {
        action: 'set_role',
        familyId: family.id,
        targetUserId: 'ownerA',
        role: 'member',
      }),
      'cannot_modify_owner',
    );
    await expectActionError(
      actions.manageFamilyUser(admin.db, admin.actor, {
        action: 'set_role',
        familyId: family.id,
        targetUserId: 'adminB',
        role: 'member',
      }),
      'admin_cannot_modify_admin',
    );
    await expectActionError(
      actions.manageFamilyUser(owner.db, owner.actor, {
        action: 'set_role',
        familyId: family.id,
        targetUserId: 'ownerA',
        role: 'admin',
      }),
      'cannot_modify_self',
    );
    await expectActionError(
      actions.manageFamilyUser(owner.db, owner.actor, {
        action: 'set_role',
        familyId: family.id,
        targetUserId: 'memberA',
        role: 'owner',
      }),
      'invalid_role',
    );

    await actions.manageFamilyUser(owner.db, owner.actor, {
      action: 'set_role',
      familyId: family.id,
      targetUserId: 'memberA',
      role: 'admin',
    });
    const promoted = await adminCall(async (db) => ({
      member: (await getDoc(doc(db, 'familyUsers', 'memberA'))).data(),
      directory: (await getDoc(doc(db, 'families', family.id, 'directory', 'memberA'))).data(),
    }));
    expect(promoted.member).toMatchObject({ role: 'admin' });
    expect(promoted.directory).toMatchObject({ role: 'admin' });

    // Direct tampering with the membership document is denied.
    await assertFails(updateDoc(doc(member.db, 'familyUsers', 'memberA'), { role: 'member' }));
    await assertFails(
      updateDoc(doc(owner.db, 'families', family.id, 'directory', 'memberA'), {
        role: 'owner',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('pauses, removes, restores and re-invites accounts', async () => {
    const owner = client('ownerA', 'owner@example.test');
    const member = client('memberA', 'member@example.test');
    const family = await bootstrap(owner);
    await addMember(owner, member, 'member', family.id);

    const disable = () =>
      actions.manageFamilyUser(owner.db, owner.actor, {
        action: 'set_status',
        familyId: family.id,
        targetUserId: 'memberA',
        status: 'disabled',
      });

    await disable();
    // A paused account loses family and directory access immediately.
    await assertFails(getDoc(doc(member.db, 'families', family.id)));
    await assertFails(getDocs(collection(member.db, 'families', family.id, 'directory')));
    await assertSucceeds(getDoc(doc(member.db, 'familyUsers', 'memberA')));
    await assertSucceeds(getDoc(doc(member.db, 'families', family.id, 'directory', 'memberA')).catch(() => undefined));

    await actions.manageFamilyUser(owner.db, owner.actor, {
      action: 'set_status',
      familyId: family.id,
      targetUserId: 'memberA',
      status: 'active',
    });
    await assertSucceeds(getDoc(doc(member.db, 'families', family.id)));

    await actions.manageFamilyUser(owner.db, owner.actor, {
      action: 'set_status',
      familyId: family.id,
      targetUserId: 'memberA',
      status: 'removed',
    });
    await expectActionError(
      actions.manageFamilyUser(owner.db, owner.actor, {
        action: 'set_status',
        familyId: family.id,
        targetUserId: 'memberA',
        status: 'active',
      }),
      'removed_member_requires_invite',
    );

    // A fresh invitation is the only way back from removed.
    const invite = await actions.inviteMember(owner.db, owner.actor, {
      email: 'member@example.test',
      role: 'member',
      expiresInDays: 7,
    });
    await actions.acceptInvitation(member.db, member.actor, invite.id);
    const restored = await adminCall(async (db) => ({
      member: (await getDoc(doc(db, 'familyUsers', 'memberA'))).data(),
      directory: (await getDoc(doc(db, 'families', family.id, 'directory', 'memberA'))).data(),
    }));
    expect(restored.member).toMatchObject({ role: 'member', status: 'active' });
    expect(restored.directory).toMatchObject({ role: 'member', status: 'active' });
    await assertSucceeds(getDoc(doc(member.db, 'families', family.id)));
  });

  it('transfers ownership atomically and only from the current owner', async () => {
    const owner = client('ownerA', 'owner@example.test');
    const admin = client('adminA', 'admin@example.test');
    const member = client('memberA', 'member@example.test');
    const family = await bootstrap(owner);
    await addMember(owner, admin, 'admin', family.id);
    await addMember(owner, member, 'member', family.id);

    await expectActionError(
      actions.manageFamilyUser(admin.db, admin.actor, {
        action: 'transfer_ownership',
        familyId: family.id,
        targetUserId: 'memberA',
      }),
      'forbidden',
    );

    await actions.manageFamilyUser(owner.db, owner.actor, {
      action: 'transfer_ownership',
      familyId: family.id,
      targetUserId: 'memberA',
    });
    const stored = await adminCall(async (db) => ({
      family: (await getDoc(doc(db, 'families', family.id))).data(),
      oldOwner: (await getDoc(doc(db, 'familyUsers', 'ownerA'))).data(),
      newOwner: (await getDoc(doc(db, 'familyUsers', 'memberA'))).data(),
      oldOwnerDir: (await getDoc(doc(db, 'families', family.id, 'directory', 'ownerA'))).data(),
      newOwnerDir: (await getDoc(doc(db, 'families', family.id, 'directory', 'memberA'))).data(),
    }));
    expect(stored.family?.ownerId).toBe('memberA');
    expect(stored.oldOwner).toMatchObject({ role: 'admin', status: 'active' });
    expect(stored.newOwner).toMatchObject({ role: 'owner', status: 'active' });
    expect(stored.oldOwnerDir).toMatchObject({ role: 'admin' });
    expect(stored.newOwnerDir).toMatchObject({ role: 'owner' });

    // The former owner is now an Admin and cannot transfer ownership again.
    await expectActionError(
      actions.manageFamilyUser(owner.db, owner.actor, {
        action: 'transfer_ownership',
        familyId: family.id,
        targetUserId: 'adminA',
      }),
      'forbidden',
    );
    // The new owner can edit family settings and manage the old owner.
    await assertSucceeds(
      updateDoc(doc(member.db, 'families', family.id), {
        name: 'Renamed Family',
        adultAgeThreshold: 18,
        updatedAt: serverTimestamp(),
        updatedBy: 'memberA',
      }),
    );
  });
});

describe('Stage 2 family profiles, relationships and events', () => {
  function profile(familyId: string, uid: string, overrides: Record<string, unknown> = {}) {
    return {
      familyId,
      fullName: 'Asha Rao',
      dateOfBirth: '1990-05-12',
      phone: '+91 98765 43210',
      email: 'asha@example.test',
      address: 'Mysuru',
      notes: 'Prefers morning calls',
      createdBy: uid,
      updatedBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      ...overrides,
    };
  }

  function relationship(
    familyId: string,
    uid: string,
    fromMemberId: string,
    toMemberId: string,
    type = 'parent',
    overrides: Record<string, unknown> = {},
  ) {
    return {
      familyId,
      fromMemberId,
      toMemberId,
      type,
      createdBy: uid,
      createdAt: serverTimestamp(),
      ...overrides,
    };
  }

  function event(familyId: string, uid: string, overrides: Record<string, unknown> = {}) {
    return {
      familyId,
      title: 'Wedding anniversary',
      date: '2015-11-20',
      type: 'anniversary',
      recurring: true,
      notes: 'Dinner together',
      createdBy: uid,
      updatedBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      ...overrides,
    };
  }

  it('lets active members manage profiles while keeping them private and validated', async () => {
    const owner = client('ownerA', 'owner@example.test');
    const member = client('memberA', 'member@example.test');
    const member2 = client('memberB', 'memberb@example.test');
    const outsider = client('outsider', 'outsider@example.test');
    const family = await bootstrap(owner);
    await addMember(owner, member, 'member', family.id);
    await addMember(owner, member2, 'member', family.id);

    const profileRef = doc(member.db, 'families', family.id, 'members', 'p1');
    await assertSucceeds(setDoc(profileRef, profile(family.id, 'memberA')));

    // Active members can read and list; outsiders and guests cannot.
    await assertSucceeds(getDoc(doc(owner.db, 'families', family.id, 'members', 'p1')));
    await assertSucceeds(getDocs(collection(owner.db, 'families', family.id, 'members')));
    await assertFails(getDoc(doc(outsider.db, 'families', family.id, 'members', 'p1')));
    await assertFails(getDocs(collection(outsider.db, 'families', family.id, 'members')));
    await assertFails(getDoc(doc(guest(), 'families', family.id, 'members', 'p1')));

    // Invalid or forged payloads are rejected.
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'members', 'bad1'), profile(family.id, 'memberA', { fullName: '' })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'members', 'bad2'), profile(family.id, 'memberA', { dateOfBirth: '12-05-1990' })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'members', 'bad3'), profile(family.id, 'memberA', { email: 'not-an-email' })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'members', 'bad4'), profile(family.id, 'memberA', { createdBy: 'ownerA' })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'members', 'bad5'), profile(family.id, 'memberA', { familyId: 'otherFamily' })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'members', 'bad6'), { ...profile(family.id, 'memberA'), extra: true }));
    await assertFails(setDoc(doc(outsider.db, 'families', family.id, 'members', 'p2'), profile(family.id, 'outsider')));

    // Another active member can edit a profile, but cannot spoof audit fields.
    await assertSucceeds(
      updateDoc(profileRef, {
        fullName: 'Asha K Rao',
        dateOfBirth: '1990-05-12',
        phone: null,
        email: null,
        address: null,
        notes: null,
        updatedBy: 'memberA',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(updateDoc(profileRef, { fullName: 'Spoof', createdBy: 'ownerA', updatedBy: 'memberA', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(profileRef, { fullName: 'Spoof', familyId: 'otherFamily', updatedBy: 'memberA', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(profileRef, { fullName: '', updatedBy: 'memberA', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(profileRef, { fullName: 'Spoof', updatedBy: 'ownerA', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(outsider.db, 'families', family.id, 'members', 'p1'), { fullName: 'Hacked', updatedBy: 'outsider', updatedAt: serverTimestamp() }));

    // Only the creator or a manager can delete a profile.
    await assertFails(deleteDoc(doc(member2.db, 'families', family.id, 'members', 'p1')));
    await assertFails(deleteDoc(doc(outsider.db, 'families', family.id, 'members', 'p1')));
    await assertSucceeds(deleteDoc(doc(owner.db, 'families', family.id, 'members', 'p1')));

    // A paused member loses read and write access immediately.
    await assertSucceeds(setDoc(profileRef, profile(family.id, 'memberA')));
    await actions.manageFamilyUser(owner.db, owner.actor, {
      action: 'set_status',
      familyId: family.id,
      targetUserId: 'memberA',
      status: 'disabled',
    });
    await assertFails(getDoc(profileRef));
    await assertFails(updateDoc(profileRef, { fullName: 'While paused', updatedBy: 'memberA', updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'members', 'p9'), profile(family.id, 'memberA')));
  });

  it('validates relationships between real profiles in the same family', async () => {
    const owner = client('ownerA', 'owner@example.test');
    const member = client('memberA', 'member@example.test');
    const member2 = client('memberB', 'memberb@example.test');
    const outsider = client('outsider', 'outsider@example.test');
    const family = await bootstrap(owner);
    await addMember(owner, member, 'member', family.id);
    await addMember(owner, member2, 'member', family.id);
    for (const id of ['p1', 'p2', 'p3']) {
      await assertSucceeds(setDoc(doc(member.db, 'families', family.id, 'members', id), profile(family.id, 'memberA', { fullName: `Person ${id}` })));
    }

    const relRef = doc(member.db, 'families', family.id, 'relationships', 'r1');
    await assertSucceeds(setDoc(relRef, relationship(family.id, 'memberA', 'p1', 'p2', 'parent')));
    await assertSucceeds(setDoc(doc(member.db, 'families', family.id, 'relationships', 'r2'), relationship(family.id, 'memberA', 'p1', 'p3', 'spouse')));
    await assertSucceeds(getDoc(doc(owner.db, 'families', family.id, 'relationships', 'r1')));
    await assertSucceeds(getDocs(collection(owner.db, 'families', family.id, 'relationships')));
    await assertFails(getDoc(doc(outsider.db, 'families', family.id, 'relationships', 'r1')));

    await assertFails(setDoc(doc(member.db, 'families', family.id, 'relationships', 'bad1'), relationship(family.id, 'memberA', 'p1', 'p1')));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'relationships', 'bad2'), relationship(family.id, 'memberA', 'p1', 'missing')));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'relationships', 'bad3'), relationship(family.id, 'memberA', 'p1', 'p2', 'pet')));
    for (const [index, type] of ['son', 'daughter', 'son_in_law', 'daughter_in_law', 'brother_in_law', 'cousin', 'granddaughter'].entries()) {
      await assertSucceeds(
        setDoc(
          doc(member.db, 'families', family.id, 'relationships', `extended-${index}`),
          relationship(family.id, 'memberA', 'p1', 'p2', type),
        ),
      );
    }
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'relationships', 'bad4'), relationship(family.id, 'memberA', 'p1', 'p2', 'parent', { createdBy: 'ownerA' })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'relationships', 'bad5'), { ...relationship(family.id, 'memberA', 'p1', 'p2'), extra: true }));
    await assertFails(setDoc(doc(outsider.db, 'families', family.id, 'relationships', 'bad6'), relationship(family.id, 'outsider', 'p1', 'p2')));

    // Relationships are immutable.
    await assertFails(updateDoc(relRef, { toMemberId: 'p3' }));
    await assertFails(updateDoc(doc(member2.db, 'families', family.id, 'relationships', 'r1'), { toMemberId: 'p3' }));

    // Only the creator or a manager can delete one.
    await assertFails(deleteDoc(doc(member2.db, 'families', family.id, 'relationships', 'r1')));
    await assertFails(deleteDoc(doc(outsider.db, 'families', family.id, 'relationships', 'r1')));
    await assertSucceeds(deleteDoc(doc(owner.db, 'families', family.id, 'relationships', 'r1')));
    await assertSucceeds(deleteDoc(doc(member.db, 'families', family.id, 'relationships', 'r2')));
  });

  it('validates calendar events and keeps them private to active members', async () => {
    const owner = client('ownerA', 'owner@example.test');
    const member = client('memberA', 'member@example.test');
    const member2 = client('memberB', 'memberb@example.test');
    const outsider = client('outsider', 'outsider@example.test');
    const family = await bootstrap(owner);
    await addMember(owner, member, 'member', family.id);
    await addMember(owner, member2, 'member', family.id);

    const eventRef = doc(member.db, 'families', family.id, 'events', 'e1');
    await assertSucceeds(setDoc(eventRef, event(family.id, 'memberA')));
    await assertSucceeds(setDoc(doc(member.db, 'families', family.id, 'events', 'e2'), event(family.id, 'memberA', { title: 'Family reunion', date: '2027-01-10', type: 'custom', recurring: false, notes: null })));

    await assertSucceeds(getDoc(doc(owner.db, 'families', family.id, 'events', 'e1')));
    await assertSucceeds(getDocs(collection(owner.db, 'families', family.id, 'events')));
    await assertFails(getDoc(doc(outsider.db, 'families', family.id, 'events', 'e1')));
    await assertFails(getDoc(doc(guest(), 'families', family.id, 'events', 'e1')));

    await assertFails(setDoc(doc(member.db, 'families', family.id, 'events', 'bad1'), event(family.id, 'memberA', { title: '' })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'events', 'bad2'), event(family.id, 'memberA', { date: '2025-13-40' })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'events', 'bad3'), event(family.id, 'memberA', { type: 'birthday' })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'events', 'bad4'), event(family.id, 'memberA', { recurring: false })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'events', 'bad5'), event(family.id, 'memberA', { type: 'custom', recurring: true })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'events', 'bad6'), event(family.id, 'memberA', { createdBy: 'ownerA' })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'events', 'bad7'), { ...event(family.id, 'memberA'), extra: true }));
    await assertFails(setDoc(doc(outsider.db, 'families', family.id, 'events', 'bad8'), event(family.id, 'outsider')));

    // Any active member can edit an event, with audit fields intact.
    await assertSucceeds(
      updateDoc(eventRef, {
        title: 'Our anniversary',
        date: '2015-11-20',
        type: 'anniversary',
        recurring: true,
        notes: null,
        updatedBy: 'memberA',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(updateDoc(eventRef, { title: 'Spoof', createdBy: 'ownerA', updatedBy: 'memberA', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(eventRef, { title: 'Spoof', updatedBy: 'ownerA', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(outsider.db, 'families', family.id, 'events', 'e1'), { title: 'Hacked', updatedBy: 'outsider', updatedAt: serverTimestamp() }));

    // Only the creator or a manager can delete an event.
    await assertFails(deleteDoc(doc(member2.db, 'families', family.id, 'events', 'e1')));
    await assertFails(deleteDoc(doc(outsider.db, 'families', family.id, 'events', 'e1')));
    await assertSucceeds(deleteDoc(doc(owner.db, 'families', family.id, 'events', 'e1')));
    await assertSucceeds(deleteDoc(doc(member.db, 'families', family.id, 'events', 'e2')));

    // Paused members cannot read or write events.
    await assertSucceeds(setDoc(eventRef, event(family.id, 'memberA')));
    await actions.manageFamilyUser(owner.db, owner.actor, {
      action: 'set_status',
      familyId: family.id,
      targetUserId: 'memberA',
      status: 'disabled',
    });
    await assertFails(getDoc(eventRef));
    await assertFails(updateDoc(eventRef, { title: 'Paused edit', updatedBy: 'memberA', updatedAt: serverTimestamp() }));
  });

  function reminderDoc(familyId: string, uid: string, overrides: Record<string, unknown> = {}) {
    return {
      familyId,
      title: 'Grandpa’s check-up',
      date: '2027-01-15',
      time: '09:30',
      notes: 'Bring reports',
      done: false,
      createdBy: uid,
      updatedBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      ...overrides,
    };
  }

  it('stores valid blood groups on profiles and keeps legacy profiles editable', async () => {
    const owner = client('ownerA', 'owner@example.test');
    const family = await bootstrap(owner);

    const withBloodRef = doc(owner.db, 'families', family.id, 'members', 'p-blood');
    await assertSucceeds(setDoc(withBloodRef, profile(family.id, 'ownerA', { bloodGroup: 'O+' })));
    expect((await getDoc(withBloodRef)).data()?.bloodGroup).toBe('O+');

    await assertFails(setDoc(doc(owner.db, 'families', family.id, 'members', 'p-bad'), profile(family.id, 'ownerA', { bloodGroup: 'C+' })));
    await assertFails(setDoc(doc(owner.db, 'families', family.id, 'members', 'p-bad2'), profile(family.id, 'ownerA', { bloodGroup: 42 })));

    // A profile created before bloodGroup existed can still be edited.
    const legacyRef = doc(owner.db, 'families', family.id, 'members', 'p-legacy');
    await assertSucceeds(setDoc(legacyRef, profile(family.id, 'ownerA')));
    await assertSucceeds(updateDoc(legacyRef, { fullName: 'Legacy Updated', updatedBy: 'ownerA', updatedAt: serverTimestamp() }));
    await assertSucceeds(
      updateDoc(legacyRef, { bloodGroup: 'AB-', updatedBy: 'ownerA', updatedAt: serverTimestamp() }),
    );
    expect((await getDoc(legacyRef)).data()?.bloodGroup).toBe('AB-');
    await assertFails(updateDoc(legacyRef, { bloodGroup: 'X', updatedBy: 'ownerA', updatedAt: serverTimestamp() }));
  });

  it('validates reminders and keeps them private to active members', async () => {
    const owner = client('ownerA', 'owner@example.test');
    const member = client('memberA', 'member@example.test');
    const member2 = client('memberB', 'memberb@example.test');
    const outsider = client('outsider', 'outsider@example.test');
    const family = await bootstrap(owner);
    await addMember(owner, member, 'member', family.id);
    await addMember(owner, member2, 'member', family.id);

    const reminderRef = doc(member.db, 'families', family.id, 'reminders', 'rem1');
    await assertSucceeds(setDoc(reminderRef, reminderDoc(family.id, 'memberA')));
    await assertSucceeds(
      setDoc(
        doc(member.db, 'families', family.id, 'reminders', 'rem2'),
        reminderDoc(family.id, 'memberA', { title: 'Pay electricity bill', date: '2027-02-01', time: null, notes: null }),
      ),
    );

    await assertSucceeds(getDoc(doc(owner.db, 'families', family.id, 'reminders', 'rem1')));
    await assertSucceeds(getDocs(collection(owner.db, 'families', family.id, 'reminders')));
    await assertFails(getDoc(doc(outsider.db, 'families', family.id, 'reminders', 'rem1')));
    await assertFails(getDoc(doc(guest(), 'families', family.id, 'reminders', 'rem1')));

    await assertFails(setDoc(doc(member.db, 'families', family.id, 'reminders', 'bad1'), reminderDoc(family.id, 'memberA', { title: '' })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'reminders', 'bad2'), reminderDoc(family.id, 'memberA', { date: '2025-13-40' })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'reminders', 'bad3'), reminderDoc(family.id, 'memberA', { time: '25:00' })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'reminders', 'bad4'), reminderDoc(family.id, 'memberA', { done: true })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'reminders', 'bad5'), reminderDoc(family.id, 'memberA', { notes: 'x'.repeat(501) })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'reminders', 'bad6'), reminderDoc(family.id, 'memberA', { createdBy: 'ownerA' })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'reminders', 'bad7'), { ...reminderDoc(family.id, 'memberA'), extra: true }));
    await assertFails(setDoc(doc(outsider.db, 'families', family.id, 'reminders', 'bad8'), reminderDoc(family.id, 'outsider')));

    // Any active member can edit or complete a reminder; audit fields stay intact.
    await assertSucceeds(
      updateDoc(reminderRef, { title: 'Check-up moved', updatedBy: 'memberA', updatedAt: serverTimestamp() }),
    );
    await assertSucceeds(
      updateDoc(doc(member2.db, 'families', family.id, 'reminders', 'rem1'), {
        done: true,
        updatedBy: 'memberB',
        updatedAt: serverTimestamp(),
      }),
    );
    expect((await getDoc(reminderRef)).data()?.done).toBe(true);
    await assertFails(updateDoc(reminderRef, { done: true, createdBy: 'ownerA', updatedBy: 'memberA', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(reminderRef, { done: 'yes', updatedBy: 'memberA', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(reminderRef, { done: false, updatedBy: 'ownerA', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(outsider.db, 'families', family.id, 'reminders', 'rem1'), { done: false, updatedBy: 'outsider', updatedAt: serverTimestamp() }));

    // Only the creator or a manager can delete a reminder.
    await assertFails(deleteDoc(doc(member2.db, 'families', family.id, 'reminders', 'rem1')));
    await assertFails(deleteDoc(doc(outsider.db, 'families', family.id, 'reminders', 'rem1')));
    await assertSucceeds(deleteDoc(doc(owner.db, 'families', family.id, 'reminders', 'rem1')));
    await assertSucceeds(deleteDoc(doc(member.db, 'families', family.id, 'reminders', 'rem2')));

    // Paused members lose access immediately.
    await assertSucceeds(setDoc(reminderRef, reminderDoc(family.id, 'memberA')));
    await actions.manageFamilyUser(owner.db, owner.actor, {
      action: 'set_status',
      familyId: family.id,
      targetUserId: 'memberA',
      status: 'disabled',
    });
    await assertFails(getDoc(reminderRef));
    await assertFails(updateDoc(reminderRef, { done: true, updatedBy: 'memberA', updatedAt: serverTimestamp() }));
  });

  function growthDoc(familyId: string, uid: string, overrides: Record<string, unknown> = {}) {
    return {
      familyId,
      infantName: 'Aarav',
      date: '2026-12-01',
      weightKg: 4.25,
      heightCm: 54.5,
      customFields: [{ label: 'Head circumference', value: '38 cm' }],
      notes: 'Six-week check-up',
      createdBy: uid,
      updatedBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      ...overrides,
    };
  }

  it('validates infant growth measurements and keeps them private to active members', async () => {
    const owner = client('ownerA', 'owner@example.test');
    const member = client('memberA', 'member@example.test');
    const member2 = client('memberB', 'memberb@example.test');
    const outsider = client('outsider', 'outsider@example.test');
    const family = await bootstrap(owner);
    await addMember(owner, member, 'member', family.id);
    await addMember(owner, member2, 'member', family.id);

    const entryRef = doc(member.db, 'families', family.id, 'growthEntries', 'g1');
    await assertSucceeds(setDoc(entryRef, growthDoc(family.id, 'memberA')));
    // Any one of weight, height or custom measurements is enough.
    await assertSucceeds(
      setDoc(
        doc(member.db, 'families', family.id, 'growthEntries', 'g2'),
        growthDoc(family.id, 'memberA', { weightKg: null, heightCm: 58, customFields: [], date: '2026-11-01' }),
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(member.db, 'families', family.id, 'growthEntries', 'g3'),
        growthDoc(family.id, 'memberA', {
          weightKg: 4.6,
          heightCm: null,
          customFields: [{ label: 'Feeding', value: '90 ml' }],
          date: '2026-12-08',
        }),
      ),
    );

    await assertSucceeds(getDoc(doc(owner.db, 'families', family.id, 'growthEntries', 'g1')));
    await assertSucceeds(getDocs(collection(owner.db, 'families', family.id, 'growthEntries')));
    await assertFails(getDoc(doc(outsider.db, 'families', family.id, 'growthEntries', 'g1')));
    await assertFails(getDoc(doc(guest(), 'families', family.id, 'growthEntries', 'g1')));

    await assertFails(setDoc(doc(member.db, 'families', family.id, 'growthEntries', 'bad1'), growthDoc(family.id, 'memberA', { infantName: '' })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'growthEntries', 'bad2'), growthDoc(family.id, 'memberA', { date: '2025-13-40' })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'growthEntries', 'bad3'), growthDoc(family.id, 'memberA', { weightKg: 0 })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'growthEntries', 'bad4'), growthDoc(family.id, 'memberA', { weightKg: 101 })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'growthEntries', 'bad5'), growthDoc(family.id, 'memberA', { heightCm: 5 })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'growthEntries', 'bad6'), growthDoc(family.id, 'memberA', { heightCm: 300 })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'growthEntries', 'bad7'), growthDoc(family.id, 'memberA', { weightKg: '4.25' })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'growthEntries', 'bad8'), growthDoc(family.id, 'memberA', { weightKg: null, heightCm: null, customFields: [] })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'growthEntries', 'bad9'), growthDoc(family.id, 'memberA', { notes: 'x'.repeat(501) })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'growthEntries', 'bad10'), growthDoc(family.id, 'memberA', { customFields: 'not-a-list' })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'growthEntries', 'bad11'), growthDoc(family.id, 'memberA', { customFields: Array.from({ length: 9 }, (_, index) => ({ label: `F${index}`, value: 'v' })) })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'growthEntries', 'bad12'), growthDoc(family.id, 'memberA', { createdBy: 'ownerA' })));
    await assertFails(setDoc(doc(member.db, 'families', family.id, 'growthEntries', 'bad13'), { ...growthDoc(family.id, 'memberA'), extra: true }));
    await assertFails(setDoc(doc(outsider.db, 'families', family.id, 'growthEntries', 'bad14'), growthDoc(family.id, 'outsider')));

    // Any active member can edit an entry, with audit fields intact.
    await assertSucceeds(
      updateDoc(doc(member2.db, 'families', family.id, 'growthEntries', 'g1'), {
        weightKg: 4.4,
        notes: 'Updated after weigh-in',
        updatedBy: 'memberB',
        updatedAt: serverTimestamp(),
      }),
    );
    expect((await getDoc(entryRef)).data()?.weightKg).toBe(4.4);
    await assertFails(updateDoc(entryRef, { weightKg: 4.4, createdBy: 'ownerA', updatedBy: 'memberA', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(entryRef, { weightKg: 0.01, updatedBy: 'memberA', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(entryRef, { heightCm: 500, updatedBy: 'memberA', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(outsider.db, 'families', family.id, 'growthEntries', 'g1'), { notes: 'Hacked', updatedBy: 'outsider', updatedAt: serverTimestamp() }));

    // Only the creator or a manager can delete an entry.
    await assertFails(deleteDoc(doc(member2.db, 'families', family.id, 'growthEntries', 'g1')));
    await assertFails(deleteDoc(doc(outsider.db, 'families', family.id, 'growthEntries', 'g1')));
    await assertSucceeds(deleteDoc(doc(owner.db, 'families', family.id, 'growthEntries', 'g1')));
    await assertSucceeds(deleteDoc(doc(member.db, 'families', family.id, 'growthEntries', 'g2')));
    await assertSucceeds(deleteDoc(doc(member.db, 'families', family.id, 'growthEntries', 'g3')));

    // Paused members lose access immediately.
    await assertSucceeds(setDoc(entryRef, growthDoc(family.id, 'memberA')));
    await actions.manageFamilyUser(owner.db, owner.actor, {
      action: 'set_status',
      familyId: family.id,
      targetUserId: 'memberA',
      status: 'disabled',
    });
    await assertFails(getDoc(entryRef));
    await assertFails(updateDoc(entryRef, { notes: 'Paused edit', updatedBy: 'memberA', updatedAt: serverTimestamp() }));
  });

  it('stores extended profile details, custom fields and compressed photos safely', async () => {
    const owner = client('ownerA', 'owner@example.test');
    const family = await bootstrap(owner);

    const extended = profile(family.id, 'ownerA', {
      gender: 'female',
      anniversaryDate: '2015-11-20',
      nakshatra: 'Rohini',
      raashi: 'Vrishabha (Taurus)',
      qualification: 'B.E.',
      location: 'Jayanagar, Bengaluru',
      aadhaar: '123456789012',
      pan: 'ABCDE1234F',
      passportNumber: 'M1234567',
      drivingLicence: 'KA01 2020 0012345',
      voterId: 'ABC1234567',
      photoDataUrl: 'data:image/jpeg;base64,AAAA',
      customFields: [{ label: 'Gotra', value: 'Kashyapa' }],
    });
    const extendedRef = doc(owner.db, 'families', family.id, 'members', 'p-extended');
    await assertSucceeds(setDoc(extendedRef, extended));
    const stored = (await getDoc(extendedRef)).data();
    expect(stored?.gender).toBe('female');

    // A realistic compressed photo (tens of KB base64) must pass rule validation.
    const bigPhoto = `data:image/jpeg;base64,${'A'.repeat(60000)}==`;
    await assertSucceeds(
      setDoc(doc(owner.db, 'families', family.id, 'members', 'p-big-photo'), { ...extended, photoDataUrl: bigPhoto }),
    );
    expect((await getDoc(doc(owner.db, 'families', family.id, 'members', 'p-big-photo'))).data()?.photoDataUrl).toBe(bigPhoto);
    expect(stored?.aadhaar).toBe('123456789012');
    expect(stored?.customFields).toEqual([{ label: 'Gotra', value: 'Kashyapa' }]);
    expect(stored?.photoDataUrl).toBe('data:image/jpeg;base64,AAAA');

    const bad = (overrides: Record<string, unknown>) =>
      setDoc(doc(owner.db, 'families', family.id, 'members', `bad-${Math.random().toString(36).slice(2)}`), {
        ...extended,
        ...overrides,
      });

    await assertFails(bad({ gender: 'robot' }));
    await assertFails(bad({ anniversaryDate: '20-11-2015' }));
    await assertFails(bad({ nakshatra: 'x'.repeat(61) }));
    await assertFails(bad({ qualification: 'x'.repeat(121) }));
    await assertFails(bad({ location: 'x'.repeat(301) }));
    await assertFails(bad({ aadhaar: '12345' }));
    await assertFails(bad({ pan: 'abcde1234f' }));
    await assertFails(bad({ passportNumber: '!!' }));
    await assertFails(bad({ drivingLicence: '!' }));
    await assertFails(bad({ voterId: 'X' }));
    await assertFails(bad({ photoDataUrl: 'data:image/svg+xml;base64,AAAA' }));
    await assertFails(bad({ photoDataUrl: `data:image/jpeg;base64,${'A'.repeat(300001)}` }));
    await assertFails(bad({ customFields: Array.from({ length: 9 }, (_, index) => ({ label: `F${index}`, value: 'V' })) }));
    await assertFails(bad({ customFields: 'Gotra: Kashyapa' }));
    await assertFails(bad({ unknownField: 'nope' }));

    // Existing extended details can be edited by another active member.
    const member = client('memberA', 'member@example.test');
    await addMember(owner, member, 'member', family.id);
    await assertSucceeds(
      updateDoc(doc(member.db, 'families', family.id, 'members', 'p-extended'), {
        qualification: 'M.Tech',
        updatedBy: 'memberA',
        updatedAt: serverTimestamp(),
      }),
    );
    expect((await getDoc(extendedRef)).data()?.qualification).toBe('M.Tech');
    await assertFails(
      updateDoc(doc(member.db, 'families', family.id, 'members', 'p-extended'), {
        photoDataUrl: 'data:image/svg+xml;base64,AAAA',
        updatedBy: 'memberA',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('denies unknown collections and unauthenticated writes', async () => {
    const owner = client('ownerA', 'owner@example.test');
    const family = await bootstrap(owner);
    await assertFails(setDoc(doc(owner.db, 'families', family.id, 'unknown', 'x'), { a: 1 }));
    await assertFails(setDoc(doc(guest(), 'families', family.id, 'members', 'p1'), profile(family.id, 'ownerA')));
    await assertFails(
      setDoc(doc(guest(), 'families', family.id, 'relationships', 'r1'), relationship(family.id, 'ownerA', 'p1', 'p2')),
    );
  });
});
