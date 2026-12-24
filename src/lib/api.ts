import type { ActionCodeSettings } from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';
import { getFunctionErrorMessage } from './errors';
import { getFirebaseFunctions } from './firebase';

/** Callable Cloud Function names deployed from functions/src/index.ts. */
export type CallableName =
  | 'bootstrapFamily'
  | 'inviteMember'
  | 'acceptInvitation'
  | 'manageFamilyUser'
  | 'revokeInvitation';

/**
 * Calls a Firebase callable Cloud Function and normalizes errors into thrown
 * Errors carrying a safe, user-facing message. Privileged writes happen only
 * inside the function using the Admin SDK.
 */
export async function invokeFunction<T>(name: CallableName, data: Record<string, unknown> = {}): Promise<T> {
  const functions = getFirebaseFunctions();
  const callable = httpsCallable<Record<string, unknown>, T>(functions, name);
  try {
    const result = await callable(data);
    return result.data;
  } catch (error) {
    const message = getFunctionErrorMessage(error, 'The request could not be completed. Please try again.');
    if (import.meta.env.DEV) console.error(`[${name}]`, error);
    throw new Error(message, { cause: error });
  }
}

/** Vite base path without its trailing slash, used as the router basename. */
export const APP_BASE_PATH = import.meta.env.BASE_URL.replace(/\/+$/, '') || '/';

/** Absolute URL of the app root, including the GitHub Pages base path. */
export function appBaseUrl(origin: string = window.location.origin): string {
  const base = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`;
  return `${origin}${base}`;
}

/** Action link handled by our own /auth/action page (verification and reset). */
export function actionCodeSettings(next: string = '/'): ActionCodeSettings {
  const safeNext = safeNextPath(next) ?? '/';
  return {
    url: `${appBaseUrl()}auth/action?next=${encodeURIComponent(safeNext)}`,
    handleCodeInApp: true,
  };
}

/** Only allow same-origin relative paths when honouring a post-login redirect. */
export function safeNextPath(value: string | null | undefined): string | null {
  if (!value) return null;
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return null;
  return value;
}
