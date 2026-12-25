import {
  GoogleAuthProvider,
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
  type Auth,
} from 'firebase/auth';
import { getAuthErrorMessage } from './errors';

export type GoogleSignInOutcome = 'signed-in' | 'redirecting';

/**
 * Starts Google sign-in. Uses a popup where possible and falls back to a
 * full-page redirect when the browser blocks popups or does not support them.
 * Always shows the Google account chooser so people can pick the invited email.
 */
export async function signInWithGoogle(auth: Auth): Promise<GoogleSignInOutcome> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    await signInWithPopup(auth, provider);
    return 'signed-in';
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, provider);
      return 'redirecting';
    }
    throw error;
  }
}

/**
 * Finishes a Google redirect sign-in and turns any failure stored by Firebase
 * into a friendly message. Returns null when there is no error to show.
 */
export async function googleRedirectError(auth: Auth, fallback: string): Promise<string | null> {
  try {
    await getRedirectResult(auth);
    return null;
  } catch (error) {
    return getAuthErrorMessage(error, fallback);
  }
}
