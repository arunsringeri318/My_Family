import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  QuerySnapshot,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type DocumentReference,
} from 'firebase/firestore';
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from 'vitest';

const PROJECT_ID = 'demo-my-family';
const FAMILY_A = 'familyA';
const FAMILY_B = 'familyB';
const OWNER = 'ownerA';
const ADMIN = 'adminA';
const MEMBER = 'memberA';
const DISABLED = 'disabledA';
const REMOVED = 'removedA';
const OTHER_OWNER = 'ownerB';
const OUTSIDER = 'outsider';

let testEnv: RulesTestEnvironment;

function asUser(uid: string) {
  return testEnv.authenticatedContext(uid).firestore();
}

function asGuest() {
  return testEnv.unauthenticatedContext().firestore();
}

function familyDoc(db: ReturnType<typeof asUser>, id: string): DocumentReference {
  return doc(db, 'families', id);
}

function validFamilyUpdate(uid: string) {
  return {
    name: 'Updated Family',
    currencyCode: 'USD',
    adultAgeThreshold: 21,
    updatedAt: serverTimestamp(),
    updatedBy: uid,
  };
}

async function membership(db: ReturnType<typeof asUser>, uid: string) {
  return getDoc(doc(db, 'familyUsers', uid));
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
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const now = new Date();

    for (const [id, name] of [
      [FAMILY_A, 'Family A'],
      [FAMILY_B, 'Family B'],
    ] as const) {
      const creator = id === FAMILY_A ? OWNER : OTHER_OWNER;
      await setDoc(doc(db, 'families', id), {
        name,
        currencyCode: 'INR',
        adultAgeThreshold: 18,
        createdBy: creator,
        updatedBy: creator,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      });
    }

    const memberships: Array<[string, string, string, string]> = [
      [OWNER, FAMILY_A, 'owner', 'active'],
      [ADMIN, FAMILY_A, 'admin', 'active'],
      [MEMBER, FAMILY_A, 'member', 'active'],
      [DISABLED, FAMILY_A, 'member', 'disabled'],
      [REMOVED, FAMILY_A, 'member', 'removed'],
      [OTHER_OWNER, FAMILY_B, 'owner', 'active'],
    ];
    for (const [uid, familyId, role, status] of memberships) {
      await setDoc(doc(db, 'familyUsers', uid), {
        familyId,
        role,
        status,
        invitedBy: null,
        joinedAt: now,
        createdAt: now,
        updatedAt: now,
        createdBy: uid,
        updatedBy: uid,
      });
      await setDoc(doc(db, 'families', familyId, 'directory', uid), {
        email: `${uid}@example.test`,
        role,
        status,
        joinedAt: now,
        createdAt: now,
        updatedAt: now,
      });
    }

    await setDoc(doc(db, 'families', FAMILY_A, 'members', 'profile1'), {
      fullName: 'Asha',
      deletedAt: null,
    });

    const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await setDoc(doc(db, 'invitations', 'invA1'), {
      familyId: FAMILY_A,
      email: 'invitee@example.test',
      role: 'member',
      invitedBy: OWNER,
      expiresAt: expires,
      acceptedAt: null,
      acceptedBy: null,
      revokedAt: null,
      createdAt: new Date(now.getTime() - 1000),
      updatedAt: now,
    });
    await setDoc(doc(db, 'invitations', 'invA2'), {
      familyId: FAMILY_A,
      email: 'accepted@example.test',
      role: 'admin',
      invitedBy: OWNER,
      expiresAt: expires,
      acceptedAt: now,
      acceptedBy: 'acceptedUid',
      revokedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(db, 'invitations', 'invB1'), {
      familyId: FAMILY_B,
      email: 'other@example.test',
      role: 'member',
      invitedBy: OTHER_OWNER,
      expiresAt: expires,
      acceptedAt: null,
      acceptedBy: null,
      revokedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(db, 'secrets', 'global'), { value: 'top-secret' });
  });
});

afterEach(async () => {
  await testEnv.clearFirestore();
});

describe('familyUsers membership documents', () => {
  it('lets a user read only their own membership document', async () => {
    const owner = asUser(OWNER);
    await assertSucceeds(membership(owner, OWNER));
    await assertFails(membership(owner, ADMIN));
    await assertFails(membership(asGuest(), OWNER));
  });

  it('never lets the browser create, change or delete memberships', async () => {
    const outsider = asUser(OUTSIDER);
    await assertFails(setDoc(doc(outsider, 'familyUsers', OUTSIDER), { familyId: FAMILY_A, role: 'owner', status: 'active' }));
    await assertFails(updateDoc(doc(asUser(MEMBER), 'familyUsers', MEMBER), { role: 'admin' }));
    await assertFails(deleteDoc(doc(asUser(OWNER), 'familyUsers', OWNER)));
  });
});

describe('families', () => {
  it('lets active members of the family read it', async () => {
    await assertSucceeds(getDoc(familyDoc(asUser(OWNER), FAMILY_A)));
    await assertSucceeds(getDoc(familyDoc(asUser(MEMBER), FAMILY_A)));
    await assertSucceeds(getDoc(familyDoc(asUser(OTHER_OWNER), FAMILY_B)));
  });

  it('denies disabled, removed, unrelated and signed-out readers', async () => {
    await assertFails(getDoc(familyDoc(asUser(DISABLED), FAMILY_A)));
    await assertFails(getDoc(familyDoc(asUser(REMOVED), FAMILY_A)));
    await assertFails(getDoc(familyDoc(asUser(MEMBER), FAMILY_B)));
    await assertFails(getDoc(familyDoc(asUser(OTHER_OWNER), FAMILY_A)));
    await assertFails(getDoc(familyDoc(asGuest(), FAMILY_A)));
  });

  it('lets owners and admins update only the validated settings fields', async () => {
    await assertSucceeds(updateDoc(familyDoc(asUser(OWNER), FAMILY_A), validFamilyUpdate(OWNER)));
    await assertSucceeds(updateDoc(familyDoc(asUser(ADMIN), FAMILY_A), validFamilyUpdate(ADMIN)));
  });

  it('denies plain members, disabled members and other families', async () => {
    await assertFails(updateDoc(familyDoc(asUser(MEMBER), FAMILY_A), validFamilyUpdate(MEMBER)));
    await assertFails(updateDoc(familyDoc(asUser(DISABLED), FAMILY_A), validFamilyUpdate(DISABLED)));
    await assertFails(updateDoc(familyDoc(asUser(OTHER_OWNER), FAMILY_A), validFamilyUpdate(OTHER_OWNER)));
    await assertFails(updateDoc(familyDoc(asUser(OTHER_OWNER), FAMILY_B), validFamilyUpdate(ADMIN)));
  });

  it('rejects invalid values and audit fields', async () => {
    const owner = asUser(OWNER);
    await assertFails(updateDoc(familyDoc(owner, FAMILY_A), { ...validFamilyUpdate(OWNER), currencyCode: 'inr' }));
    await assertFails(updateDoc(familyDoc(owner, FAMILY_A), { ...validFamilyUpdate(OWNER), currencyCode: 'US' }));
    await assertFails(updateDoc(familyDoc(owner, FAMILY_A), { ...validFamilyUpdate(OWNER), name: '' }));
    await assertFails(updateDoc(familyDoc(owner, FAMILY_A), { ...validFamilyUpdate(OWNER), name: 'a'.repeat(81) }));
    await assertFails(updateDoc(familyDoc(owner, FAMILY_A), { ...validFamilyUpdate(OWNER), adultAgeThreshold: 0 }));
    await assertFails(updateDoc(familyDoc(owner, FAMILY_A), { ...validFamilyUpdate(OWNER), adultAgeThreshold: 121 }));
    await assertFails(updateDoc(familyDoc(owner, FAMILY_A), { ...validFamilyUpdate(OWNER), adultAgeThreshold: 18.5 }));
    await assertFails(updateDoc(familyDoc(owner, FAMILY_A), { ...validFamilyUpdate(ADMIN) }));
    await assertFails(updateDoc(familyDoc(owner, FAMILY_A), { name: 'Only a name' }));
    await assertFails(updateDoc(familyDoc(owner, FAMILY_A), { ...validFamilyUpdate(OWNER), createdBy: ADMIN }));
    await assertFails(updateDoc(familyDoc(owner, FAMILY_A), { ...validFamilyUpdate(OWNER), deletedAt: new Date() }));
    await assertFails(updateDoc(familyDoc(owner, FAMILY_A), { ...validFamilyUpdate(OWNER), ownerId: ADMIN }));
  });

  it('never lets the browser create or delete a family', async () => {
    const owner = asUser(OWNER);
    await assertFails(
      setDoc(doc(owner, 'families', 'newFamily'), {
        name: 'New',
        currencyCode: 'INR',
        adultAgeThreshold: 18,
        createdBy: OWNER,
        updatedBy: OWNER,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        deletedAt: null,
      }),
    );
    await assertFails(deleteDoc(familyDoc(owner, FAMILY_A)));
  });
});

describe('family directory and member profiles', () => {
  it('lets active members read the directory and count active logins', async () => {
    const member = asUser(MEMBER);
    await assertSucceeds(getDocs(collection(member, 'families', FAMILY_A, 'directory')));
    await assertSucceeds(
      getDocs(query(collection(member, 'families', FAMILY_A, 'directory'), where('status', '==', 'active'))),
    );
    const snapshot = (await getDocs(
      query(collection(member, 'families', FAMILY_A, 'directory'), where('status', '==', 'active')),
    )) as QuerySnapshot<{ status: string }>;
    const statuses = snapshot.docs.map((entry) => entry.data().status);
    if (statuses.some((status) => status !== 'active')) throw new Error('active filter leaked inactive entries');
  });

  it('denies directory reads to other families, removed accounts and guests', async () => {
    await assertFails(getDocs(collection(asUser(OTHER_OWNER), 'families', FAMILY_A, 'directory')));
    await assertFails(getDocs(collection(asUser(DISABLED), 'families', FAMILY_A, 'directory')));
    await assertFails(getDocs(collection(asUser(REMOVED), 'families', FAMILY_A, 'directory')));
    await assertFails(getDocs(collection(asGuest(), 'families', FAMILY_A, 'directory')));
  });

  it('never lets the browser write directory entries or member profiles', async () => {
    const owner = asUser(OWNER);
    await assertFails(
      setDoc(doc(owner, 'families', FAMILY_A, 'directory', 'ghost'), { email: 'ghost@example.test', role: 'owner', status: 'active' }),
    );
    await assertFails(updateDoc(doc(owner, 'families', FAMILY_A, 'directory', MEMBER), { role: 'admin' }));
    await assertFails(updateDoc(doc(owner, 'families', FAMILY_A, 'members', 'profile1'), { fullName: 'Changed' }));
    await assertFails(
      setDoc(doc(owner, 'families', FAMILY_A, 'members', 'profile2'), { fullName: 'New Person', deletedAt: null }),
    );
  });

  it('lets active members read profiles and keeps them private from everyone else', async () => {
    await assertSucceeds(getDoc(doc(asUser(MEMBER), 'families', FAMILY_A, 'members', 'profile1')));
    await assertFails(getDoc(doc(asUser(OTHER_OWNER), 'families', FAMILY_A, 'members', 'profile1')));
    await assertFails(getDoc(doc(asUser(DISABLED), 'families', FAMILY_A, 'members', 'profile1')));
    await assertFails(getDoc(doc(asGuest(), 'families', FAMILY_A, 'members', 'profile1')));
  });
});

describe('invitations', () => {
  it('lets managers list and read invitations for their own family', async () => {
    for (const uid of [OWNER, ADMIN]) {
      const db = asUser(uid);
      const snapshot = await assertSucceeds(
        getDocs(
          query(
            collection(db, 'invitations'),
            where('familyId', '==', FAMILY_A),
            orderBy('createdAt', 'desc'),
            limit(30),
          ),
        ),
      );
      const ids = (snapshot as QuerySnapshot).docs.map((entry) => entry.id);
      if (ids.includes('invB1') || !ids.includes('invA1')) throw new Error(`unexpected invitations: ${ids.join(',')}`);
      await assertSucceeds(getDoc(doc(db, 'invitations', 'invA1')));
    }
  });

  it('denies invitation reads to plain members, other families and guests', async () => {
    const list = (db: ReturnType<typeof asUser>, familyId: string) =>
      getDocs(query(collection(db, 'invitations'), where('familyId', '==', familyId)));
    await assertFails(list(asUser(MEMBER), FAMILY_A));
    await assertFails(list(asUser(OTHER_OWNER), FAMILY_A));
    await assertFails(list(asGuest(), FAMILY_A));
    await assertFails(getDoc(doc(asUser(OTHER_OWNER), 'invitations', 'invA1')));
    await assertFails(getDoc(doc(asUser(OWNER), 'invitations', 'invB1')));
    await assertFails(getDoc(doc(asUser(DISABLED), 'invitations', 'invA1')));
    // The other family's owner can still list their own family's invitations.
    await assertSucceeds(list(asUser(OTHER_OWNER), FAMILY_B));
  });

  it('never lets the browser create, accept or revoke invitations directly', async () => {
    const member = asUser(MEMBER);
    await assertFails(
      setDoc(doc(member, 'invitations', 'forged'), {
        familyId: FAMILY_A,
        email: 'member@example.test',
        role: 'admin',
        acceptedAt: null,
        revokedAt: null,
      }),
    );
    await assertFails(updateDoc(doc(asUser(OWNER), 'invitations', 'invA1'), { role: 'admin' }));
    await assertFails(updateDoc(doc(member, 'invitations', 'invA1'), { acceptedAt: new Date() }));
    await assertFails(deleteDoc(doc(asUser(OWNER), 'invitations', 'invA1')));
  });
});

describe('default deny', () => {
  it('keeps unexpected collections and documents unreadable and unwritable', async () => {
    const owner = asUser(OWNER);
    await assertFails(getDoc(doc(owner, 'secrets', 'global')));
    await assertFails(setDoc(doc(owner, 'secrets', 'global'), { value: 'changed' }));
    await assertFails(setDoc(doc(owner, 'families', FAMILY_A, 'unknown', 'x'), { a: 1 }));
  });
});
