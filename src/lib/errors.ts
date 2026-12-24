import { ERROR_MESSAGES, type AppErrorCode } from '../../functions/src/shared/errors';

const NETWORK_MESSAGE = 'We could not reach the server. Check your internet connection and try again.';

const AUTH_MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'That email and password do not match. Check them and try again.',
  'auth/invalid-login-credentials': 'That email and password do not match. Check them and try again.',
  'auth/wrong-password': 'That email and password do not match. Check them and try again.',
  'auth/user-not-found': 'That email and password do not match. Check them and try again.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/missing-email': 'Enter an email address.',
  'auth/email-already-in-use': 'An account with this email already exists. Sign in or reset your password.',
  'auth/weak-password': 'Choose a stronger password with at least 8 characters, a letter and a number.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/user-disabled': 'This account has been disabled. Contact the project owner if you think this is a mistake.',
  'auth/network-request-failed': NETWORK_MESSAGE,
  'auth/expired-action-code': 'This link has expired. Request a new one and try again.',
  'auth/invalid-action-code': 'This link is no longer valid or has already been used. Request a new one and try again.',
  'auth/user-token-expired': 'Your session has expired. Sign in again.',
  'auth/requires-recent-login': 'Please sign in again to continue.',
  'auth/operation-not-allowed': 'Email and password sign-in is not enabled for this Firebase project yet.',
  'auth/unauthorized-domain':
    'This website is not yet authorized to send sign-in emails. Ask the project owner to add this domain in Firebase Authentication → Settings → Authorized domains.',
  'auth/unauthorized-continue-url':
    'This website is not yet authorized for sign-in emails. Ask the project owner to add this domain in Firebase Authentication → Settings → Authorized domains.',
};

interface ErrorLike {
  code?: string;
  message?: string;
  name?: string;
  details?: unknown;
}

function asErrorLike(error: unknown): ErrorLike {
  if (typeof error === 'object' && error !== null) return error as ErrorLike;
  return { message: typeof error === 'string' ? error : undefined };
}

function codeFrom(error: unknown): string {
  const code = asErrorLike(error).code;
  return typeof code === 'string' ? code : '';
}

/** Maps Firebase Auth errors to friendly text without exposing internals. */
export function getAuthErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const code = codeFrom(error);
  if (code && AUTH_MESSAGES[code]) return AUTH_MESSAGES[code] as string;
  const message = (asErrorLike(error).message ?? '').toLowerCase();
  if (message.includes('network') || message.includes('failed to fetch') || message.includes('offline')) {
    return NETWORK_MESSAGE;
  }
  return fallback;
}

function appErrorDetail(error: unknown): AppErrorCode | null {
  const details = asErrorLike(error).details;
  if (typeof details !== 'object' || details === null) return null;
  const code = (details as { code?: unknown }).code;
  if (typeof code === 'string' && Object.prototype.hasOwnProperty.call(ERROR_MESSAGES, code)) {
    return code as AppErrorCode;
  }
  return null;
}

/** Converts callable Cloud Function errors into readable, safe messages. */
export function getFunctionErrorMessage(error: unknown, fallback: string): string {
  const detail = appErrorDetail(error);
  if (detail) return ERROR_MESSAGES[detail];

  const like = asErrorLike(error);
  const code = codeFrom(error);
  if (code === 'functions/unauthenticated') return ERROR_MESSAGES.not_authenticated;
  if (code === 'functions/permission-denied') return ERROR_MESSAGES.forbidden;
  if (code === 'functions/unavailable' || code === 'functions/deadline-exceeded') return NETWORK_MESSAGE;
  if (code === 'functions/internal' || code === 'functions/unknown') return ERROR_MESSAGES.internal_error;

  const message = (like.message ?? '').toLowerCase();
  if (message.includes('network') || message.includes('failed to fetch') || message.includes('offline')) {
    return NETWORK_MESSAGE;
  }
  return fallback;
}

/** Maps Firestore client errors to friendly text without exposing internals. */
export function getFirestoreErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const code = codeFrom(error);
  if (code === 'permission-denied') return ERROR_MESSAGES.forbidden;
  if (code === 'unauthenticated') return 'Your session has expired. Sign in again.';
  if (code === 'unavailable' || code === 'deadline-exceeded' || code === 'cancelled') return NETWORK_MESSAGE;
  if (code === 'failed-precondition') {
    return 'This family space is not fully set up yet. Ask the project owner to deploy the Firestore indexes, then try again.';
  }
  if (code === 'not-found') return ERROR_MESSAGES.family_not_found;
  return fallback;
}

export function getErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
