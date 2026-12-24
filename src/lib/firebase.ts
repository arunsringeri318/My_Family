import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';
import { firebaseConfig, useFirebaseEmulators } from './env';

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;
let emulatorsConnected = false;

function ensureApp(): FirebaseApp {
  if (cachedApp) return cachedApp;
  if (!firebaseConfig.ok || !firebaseConfig.config) {
    throw new Error('Firebase is not configured. Add the VITE_FIREBASE_* values to .env and restart the app.');
  }
  cachedApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig.config);
  return cachedApp;
}

function connectEmulatorsOnce(): void {
  if (emulatorsConnected || !useFirebaseEmulators) return;
  emulatorsConnected = true;
  connectAuthEmulator(getFirebaseAuth(), 'http://127.0.0.1:9098', { disableWarnings: true });
  connectFirestoreEmulator(getFirebaseDb(), '127.0.0.1', 8181);
}

export function isFirebaseConfigured(): boolean {
  return firebaseConfig.ok;
}

export function getFirebaseAuth(): Auth {
  if (!cachedAuth) cachedAuth = getAuth(ensureApp());
  return cachedAuth;
}

export function getFirebaseDb(): Firestore {
  if (!cachedDb) cachedDb = getFirestore(ensureApp());
  return cachedDb;
}

/** Returns the Firebase app, auth and Firestore, connecting local emulators in dev. */
export function requireFirebase() {
  const app = ensureApp();
  const auth = getFirebaseAuth();
  const db = getFirebaseDb();
  connectEmulatorsOnce();
  return { app, auth, db };
}

/** Test-only helper to drop cached SDK instances between specs. */
export function resetFirebaseForTests(): void {
  cachedApp = null;
  cachedAuth = null;
  cachedDb = null;
  emulatorsConnected = false;
}
