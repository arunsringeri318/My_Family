export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

export interface FirebaseConfigResult {
  ok: boolean;
  /** Present only when `ok` is true. */
  config: FirebaseWebConfig | null;
  /** Safe, user-facing explanation when configuration is missing or unsafe. */
  problem: string | null;
}

export interface RawFirebaseEnv {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
}

const ENV_NAMES: Record<keyof FirebaseWebConfig, string> = {
  apiKey: 'VITE_FIREBASE_API_KEY',
  authDomain: 'VITE_FIREBASE_AUTH_DOMAIN',
  projectId: 'VITE_FIREBASE_PROJECT_ID',
  storageBucket: 'VITE_FIREBASE_STORAGE_BUCKET',
  messagingSenderId: 'VITE_FIREBASE_MESSAGING_SENDER_ID',
  appId: 'VITE_FIREBASE_APP_ID',
};

const ORDER: Array<keyof FirebaseWebConfig> = [
  'apiKey',
  'authDomain',
  'projectId',
  'storageBucket',
  'messagingSenderId',
  'appId',
];

function isPlaceholder(value: string): boolean {
  return !value || /^YOUR_/i.test(value) || /^<.*>$/.test(value) || /your[_-]/i.test(value);
}

/** Detects private keys / service-account JSON that must never reach a browser. */
export function looksLikeSecretValue(value: string): boolean {
  const lowered = value.toLowerCase();
  return (
    lowered.includes('private_key') ||
    lowered.includes('-----begin') ||
    lowered.includes('"type": "service_account"') ||
    lowered.includes('"type":"service_account"') ||
    lowered.startsWith('{')
  );
}

function isValidWebApiKey(value: string): boolean {
  return value.length >= 8 && value.length <= 256 && !/\s/.test(value) && !isPlaceholder(value);
}

function isValidHostname(value: string): boolean {
  return /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/i.test(value);
}

function isValidProjectId(value: string): boolean {
  return /^[a-z0-9][a-z0-9-]{2,62}[a-z0-9]$/.test(value);
}

function isValidBucket(value: string): boolean {
  return /^[a-z0-9][a-z0-9._-]{2,120}$/i.test(value);
}

function isValidSenderId(value: string): boolean {
  return /^\d{6,20}$/.test(value);
}

function isValidAppId(value: string): boolean {
  return /^1:\d+:(web|android|ios):[A-Za-z0-9_-]+$/.test(value);
}

/**
 * Validates the public Firebase web app configuration. Values are identifiers,
 * not server secrets, but the app still refuses placeholders, incomplete
 * configuration, and anything that looks like a private key.
 */
export function evaluateFirebaseConfig(raw: RawFirebaseEnv): FirebaseConfigResult {
  const values = {} as Record<keyof FirebaseWebConfig, string>;
  for (const key of ORDER) values[key] = (raw[key] ?? '').trim();

  const empty = ORDER.filter((key) => !values[key]);
  if (empty.length === ORDER.length) {
    return {
      ok: false,
      config: null,
      problem:
        'Firebase is not configured yet. Add VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_STORAGE_BUCKET, VITE_FIREBASE_MESSAGING_SENDER_ID and VITE_FIREBASE_APP_ID to your .env file (copy .env.example to start).',
    };
  }

  const placeholders = ORDER.filter((key) => values[key] && isPlaceholder(values[key]));
  if (placeholders.length > 0) {
    return {
      ok: false,
      config: null,
      problem: `Replace the placeholder value${placeholders.length > 1 ? 's' : ''} for ${placeholders.map((key) => ENV_NAMES[key]).join(', ')} in your .env file with the real values from Firebase Console → Project settings → Your apps.`,
    };
  }
  if (empty.length > 0) {
    return {
      ok: false,
      config: null,
      problem: `Firebase configuration is incomplete. Set ${empty.map((key) => ENV_NAMES[key]).join(', ')} in your .env file with values from Firebase Console → Project settings → Your apps.`,
    };
  }

  if (looksLikeSecretValue(values.apiKey)) {
    return {
      ok: false,
      config: null,
      problem:
        'The configured VITE_FIREBASE_API_KEY looks like a private key or service-account JSON. Remove it immediately and use the public Firebase web API key from your web app settings instead.',
    };
  }

  if (!isValidWebApiKey(values.apiKey)) {
    return {
      ok: false,
      config: null,
      problem: 'VITE_FIREBASE_API_KEY does not look like a Firebase web API key.',
    };
  }
  if (!isValidHostname(values.authDomain)) {
    return {
      ok: false,
      config: null,
      problem: 'VITE_FIREBASE_AUTH_DOMAIN must be a hostname such as your-project.firebaseapp.com (no https://).',
    };
  }
  if (!isValidProjectId(values.projectId)) {
    return {
      ok: false,
      config: null,
      problem: 'VITE_FIREBASE_PROJECT_ID must be your Firebase project ID, such as myfamilysringeri.',
    };
  }
  if (!isValidBucket(values.storageBucket)) {
    return {
      ok: false,
      config: null,
      problem:
        'VITE_FIREBASE_STORAGE_BUCKET must be your Storage bucket name, such as your-project.firebasestorage.app.',
    };
  }
  if (!isValidSenderId(values.messagingSenderId)) {
    return {
      ok: false,
      config: null,
      problem: 'VITE_FIREBASE_MESSAGING_SENDER_ID must be the numeric sender ID from your Firebase web app config.',
    };
  }
  if (!isValidAppId(values.appId)) {
    return {
      ok: false,
      config: null,
      problem: 'VITE_FIREBASE_APP_ID must be the app ID from your Firebase web app config, such as 1:1234567890:web:abc123.',
    };
  }

  return { ok: true, config: { ...values }, problem: null };
}

export function readFirebaseConfig(): FirebaseConfigResult {
  return evaluateFirebaseConfig({
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
    appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
  });
}

/** True only in dev builds that explicitly opt in to local Firebase emulators. */
export function emulatorsRequested(): boolean {
  return (
    Boolean(import.meta.env.DEV) &&
    String(import.meta.env.VITE_USE_FIREBASE_EMULATORS ?? '').toLowerCase() === 'true'
  );
}

export const firebaseConfig = readFirebaseConfig();
export const useFirebaseEmulators = emulatorsRequested();
