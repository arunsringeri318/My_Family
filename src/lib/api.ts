import type { ActionCodeSettings } from 'firebase/auth';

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
