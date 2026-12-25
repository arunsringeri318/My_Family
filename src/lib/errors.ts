import { AppError, ERROR_MESSAGES, type AppErrorCode } from '../shared/errors';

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
  'auth/operation-not-allowed': 'This sign-in method is not enabled for this Firebase project yet. Ask the project owner to enable it.',
  'auth/account-exists-with-different-credential':
    'An account already exists with this email. Sign in using the method you used before, such as email and password.',
  'auth/popup-closed-by-user': 'Google sign-in was cancelled. Try again when you’re ready.',
  'auth/cancelled-popup-request': 'Google sign-in was cancelled. Try again when you’re ready.',
  'auth/popup-blocked':
    'Your browser blocked the Google sign-in window. Allow pop-ups for this site, then try again.',
  'auth/unauthorized-domain':
    'This website is not yet authorized for sign-in. Ask the project owner to add this domain in Firebase Authentication → Settings → Authorized domains.',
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

/** Maps Firestore client errors to friendly text without exposing internals. */
export function getFirestoreErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  // AppError messages are already safe, user-facing validation/domain messages.
  if (error instanceof AppError) return error.message;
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

/** Builds a safe user-facing message for a stable domain error code. */
export function messageForCode(code: AppErrorCode): string {
  return ERROR_MESSAGES[code];
}

export function getErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
