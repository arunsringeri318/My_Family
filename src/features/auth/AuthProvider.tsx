import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { onAuthStateChanged, reload, signOut as firebaseSignOut, type User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { firebaseConfig } from '@/lib/env';
import { ensureUserProfile } from '@/lib/family-client';
import { getFirebaseAuth, getFirebaseDb } from '@/lib/firebase';
import type { FamilyRole, FamilyUserStatus, Membership } from '@/types/domain';
import { AuthContext } from './auth-context';

function toIso(value: unknown): string | null {
  if (value && typeof (value as { toDate?: unknown }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return typeof value === 'string' ? value : null;
}

function isFamilyRole(value: unknown): value is FamilyRole {
  return value === 'owner' || value === 'admin' || value === 'member';
}

function isFamilyUserStatus(value: unknown): value is FamilyUserStatus {
  return value === 'active' || value === 'disabled' || value === 'removed';
}

/**
 * Loads the caller's single membership document (familyUsers/{uid}) and the
 * family it belongs to (families/{familyId}). Both are read-only from the
 * browser; the family actions own every write.
 */
async function fetchMembership(userId: string): Promise<Membership | null> {
  const db = getFirebaseDb();
  const membershipSnap = await getDoc(doc(db, 'familyUsers', userId));
  if (!membershipSnap.exists()) return null;

  const data = membershipSnap.data();
  const familyId = typeof data.familyId === 'string' ? data.familyId : '';
  const role = data.role;
  const status = data.status;
  if (!familyId || !isFamilyRole(role) || !isFamilyUserStatus(status)) {
    throw new Error('Your family access record is incomplete. Ask the family owner for help.');
  }

  const familySnap = await getDoc(doc(db, 'families', familyId));
  if (!familySnap.exists() || familySnap.get('deletedAt') != null) {
    throw new Error('This family is no longer available.');
  }
  const familyData = familySnap.data();

  return {
    id: membershipSnap.id,
    familyId,
    userId,
    role,
    status,
    joinedAt: toIso(data.joinedAt),
    family: {
      id: familySnap.id,
      name: typeof familyData.name === 'string' ? familyData.name : 'My Family',
      adultAgeThreshold: typeof familyData.adultAgeThreshold === 'number' ? familyData.adultAgeThreshold : 18,
    },
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const configured = firebaseConfig.ok;
  const [user, setUser] = useState<User | null>(null);
  // Firebase mutates the User object in place on reload(), so bump an epoch to
  // make consumers re-render after verification or profile refreshes.
  const [userEpoch, setUserEpoch] = useState(0);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [membershipError, setMembershipError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(configured);
  const [membershipLoading, setMembershipLoading] = useState(false);

  const userRef = useRef<User | null>(null);
  const seqRef = useRef(0);
  const activeRef = useRef(true);

  const applyUser = useCallback(async (nextUser: User | null) => {
    const seq = ++seqRef.current;
    userRef.current = nextUser;
    setUser(nextUser);
    setUserEpoch((value) => value + 1);
    setMembershipError(null);

    if (!nextUser) {
      setMembership(null);
      setMembershipLoading(false);
      setLoading(false);
      return;
    }

    setMembershipLoading(true);
    try {
      const nextMembership = await fetchMembership(nextUser.uid);
      if (!activeRef.current || seq !== seqRef.current) return;
      setMembership(nextMembership);
    } catch (error) {
      if (!activeRef.current || seq !== seqRef.current) return;
      console.error('[auth] membership lookup failed', error);
      setMembership(null);
      const detail = error instanceof Error ? error.message : '';
      setMembershipError(
        detail && !/network|offline|unavailable/i.test(detail)
          ? detail
          : 'We could not load your family access. Check your connection and try again.',
      );
    } finally {
      if (activeRef.current && seq === seqRef.current) {
        setMembershipLoading(false);
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!configured || !user?.email || !user.emailVerified) return;
    void ensureUserProfile(user.displayName).catch((error) => {
      console.warn('[auth] login directory update failed', error);
    });
  }, [configured, user, userEpoch]);

  useEffect(() => {
    activeRef.current = true;
    if (!configured) {
      // `loading` was already initialised to false when Firebase is absent.
      return () => {
        activeRef.current = false;
      };
    }

    const unsubscribe = onAuthStateChanged(getFirebaseAuth(), (nextUser) => {
      if (activeRef.current) void applyUser(nextUser);
    });

    return () => {
      activeRef.current = false;
      unsubscribe();
    };
  }, [applyUser, configured]);

  const refreshMembership = useCallback(async (): Promise<Membership | null> => {
    const currentUser = userRef.current;
    if (!currentUser) {
      setMembership(null);
      return null;
    }

    const seq = ++seqRef.current;
    setMembershipLoading(true);
    setMembershipError(null);
    try {
      const nextMembership = await fetchMembership(currentUser.uid);
      if (activeRef.current && seq === seqRef.current) setMembership(nextMembership);
      return nextMembership;
    } catch (error) {
      console.error('[auth] membership refresh failed', error);
      if (activeRef.current && seq === seqRef.current) {
        setMembershipError('We could not refresh your family access. Check your connection and try again.');
      }
      throw error;
    } finally {
      if (activeRef.current && seq === seqRef.current) setMembershipLoading(false);
    }
  }, []);

  const refreshUser = useCallback(async (): Promise<User | null> => {
    if (!configured) return null;
    const auth = getFirebaseAuth();
    const current = auth.currentUser;
    if (!current) return null;
    try {
      await reload(current);
      await current.getIdToken(true);
    } catch (error) {
      console.error('[auth] user reload failed', error);
    }
    if (activeRef.current && userRef.current?.uid === current.uid) {
      userRef.current = current;
      setUser(current);
      setUserEpoch((value) => value + 1);
    }
    return current;
  }, [configured]);

  const signOut = useCallback(async () => {
    if (!configured) return;
    try {
      await firebaseSignOut(getFirebaseAuth());
    } catch (error) {
      console.error('[auth] sign out failed, clearing local state', error);
    }
    seqRef.current += 1;
    userRef.current = null;
    setUser(null);
    setMembership(null);
    setMembershipError(null);
    setMembershipLoading(false);
    setLoading(false);
  }, [configured]);

  const value = useMemo(
    () => ({
      configured,
      user,
      membership,
      loading,
      membershipLoading,
      membershipError,
      refreshMembership,
      refreshUser,
      signOut,
    }),
    // userEpoch intentionally participates so a reloaded User triggers updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [configured, user, userEpoch, membership, loading, membershipLoading, membershipError, refreshMembership, refreshUser, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
