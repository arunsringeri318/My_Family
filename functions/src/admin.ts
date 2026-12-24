import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

// Application Default Credentials are supplied by Cloud Functions at runtime
// and by the Firebase emulators during local development.
if (getApps().length === 0) initializeApp();

export const db = getFirestore();
export const auth = getAuth();
