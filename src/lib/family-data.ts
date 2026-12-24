import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  type DocumentData,
  type Firestore,
} from 'firebase/firestore';
import { AppError } from '../shared/errors';
import {
  validateFamilyEventInput,
  validateMemberInput,
  validateRelationshipInput,
} from '../shared/validation';
import { getFirebaseAuth, getFirebaseDb } from './firebase';
import type {
  FamilyEvent,
  FamilyEventType,
  FamilyMember,
  FamilyRelationship,
  RelationshipType,
} from '@/types/domain';

/**
 * Stage 2 family-data operations. Like the Stage 1 actions these are client
 * writes validated by firestore.rules; validation here gives clear messages
 * and prevents malformed documents before a write is sent.
 */

function currentUid(): string {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new AppError(401, 'not_authenticated');
  if (!user.emailVerified) throw new AppError(403, 'email_not_verified');
  return user.uid;
}

function timestampToIso(value: unknown): string | null {
  if (value && typeof value === 'object' && 'toDate' in value) {
    const date = (value as { toDate: () => Date }).toDate();
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  return null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function memberFromDoc(id: string, data: DocumentData): FamilyMember {
  return {
    id,
    fullName: typeof data.fullName === 'string' ? data.fullName : '',
    dateOfBirth: stringOrNull(data.dateOfBirth),
    phone: stringOrNull(data.phone),
    email: stringOrNull(data.email),
    address: stringOrNull(data.address),
    notes: stringOrNull(data.notes),
    createdBy: typeof data.createdBy === 'string' ? data.createdBy : '',
    updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : '',
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function relationshipFromDoc(id: string, data: DocumentData): FamilyRelationship {
  return {
    id,
    fromMemberId: typeof data.fromMemberId === 'string' ? data.fromMemberId : '',
    toMemberId: typeof data.toMemberId === 'string' ? data.toMemberId : '',
    type: (data.type === 'spouse' || data.type === 'sibling' ? data.type : 'parent') as RelationshipType,
    createdBy: typeof data.createdBy === 'string' ? data.createdBy : '',
    createdAt: timestampToIso(data.createdAt),
  };
}

function eventFromDoc(id: string, data: DocumentData): FamilyEvent {
  return {
    id,
    title: typeof data.title === 'string' ? data.title : '',
    date: typeof data.date === 'string' ? data.date : '',
    type: (data.type === 'anniversary' ? 'anniversary' : 'custom') as FamilyEventType,
    recurring: data.recurring === true,
    notes: stringOrNull(data.notes),
    createdBy: typeof data.createdBy === 'string' ? data.createdBy : '',
    updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : '',
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function familyCollection(db: Firestore, familyId: string, name: string) {
  return collection(db, 'families', familyId, name);
}

export async function loadFamilyMembers(familyId: string): Promise<FamilyMember[]> {
  const db = getFirebaseDb();
  const snapshot = await getDocs(query(familyCollection(db, familyId, 'members'), orderBy('fullName')));
  return snapshot.docs.map((item) => memberFromDoc(item.id, item.data()));
}

export async function loadFamilyRelationships(familyId: string): Promise<FamilyRelationship[]> {
  const db = getFirebaseDb();
  const snapshot = await getDocs(query(familyCollection(db, familyId, 'relationships'), orderBy('createdAt')));
  return snapshot.docs.map((item) => relationshipFromDoc(item.id, item.data()));
}

export async function loadFamilyEvents(familyId: string): Promise<FamilyEvent[]> {
  const db = getFirebaseDb();
  const snapshot = await getDocs(query(familyCollection(db, familyId, 'events'), orderBy('date')));
  return snapshot.docs.map((item) => eventFromDoc(item.id, item.data()));
}

export async function createFamilyMember(familyId: string, input: unknown): Promise<string> {
  const parsed = validateMemberInput(input);
  if (!parsed.ok) throw new Error(parsed.error);
  const uid = currentUid();
  const db = getFirebaseDb();
  const created = await addDoc(familyCollection(db, familyId, 'members'), {
    familyId,
    ...parsed.value,
    createdBy: uid,
    updatedBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return created.id;
}

export async function updateFamilyMember(familyId: string, memberId: string, input: unknown): Promise<void> {
  const parsed = validateMemberInput(input);
  if (!parsed.ok) throw new Error(parsed.error);
  const uid = currentUid();
  const db = getFirebaseDb();
  await updateDoc(doc(db, 'families', familyId, 'members', memberId), {
    ...parsed.value,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteFamilyMember(familyId: string, memberId: string): Promise<void> {
  currentUid();
  const db = getFirebaseDb();
  await deleteDoc(doc(db, 'families', familyId, 'members', memberId));
}

export async function createFamilyRelationship(familyId: string, input: unknown): Promise<string> {
  const parsed = validateRelationshipInput(input);
  if (!parsed.ok) throw new Error(parsed.error);
  const uid = currentUid();
  const db = getFirebaseDb();
  const created = await addDoc(familyCollection(db, familyId, 'relationships'), {
    familyId,
    ...parsed.value,
    createdBy: uid,
    createdAt: serverTimestamp(),
  });
  return created.id;
}

export async function deleteFamilyRelationship(familyId: string, relationshipId: string): Promise<void> {
  currentUid();
  const db = getFirebaseDb();
  await deleteDoc(doc(db, 'families', familyId, 'relationships', relationshipId));
}

export async function createFamilyEvent(familyId: string, input: unknown): Promise<string> {
  const parsed = validateFamilyEventInput(input);
  if (!parsed.ok) throw new Error(parsed.error);
  const uid = currentUid();
  const db = getFirebaseDb();
  const created = await addDoc(familyCollection(db, familyId, 'events'), {
    familyId,
    ...parsed.value,
    createdBy: uid,
    updatedBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return created.id;
}

export async function updateFamilyEvent(familyId: string, eventId: string, input: unknown): Promise<void> {
  const parsed = validateFamilyEventInput(input);
  if (!parsed.ok) throw new Error(parsed.error);
  const uid = currentUid();
  const db = getFirebaseDb();
  await updateDoc(doc(db, 'families', familyId, 'events', eventId), {
    ...parsed.value,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteFamilyEvent(familyId: string, eventId: string): Promise<void> {
  currentUid();
  const db = getFirebaseDb();
  await deleteDoc(doc(db, 'families', familyId, 'events', eventId));
}
