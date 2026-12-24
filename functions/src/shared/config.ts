/**
 * Deployment region for callable Cloud Functions. Keep this in sync with the
 * region chosen when deploying; the browser client reads the same constant.
 * Firestore itself can live in any region.
 */
export const FUNCTIONS_REGION = 'asia-south1';

/** Private Storage folder for family files. */
export const FAMILY_FILES_PREFIX = 'families';

/** Public app URL (GitHub Pages project site) used for invitation links when APP_BASE_URL is unset. */
export const DEFAULT_APP_BASE_URL = 'https://arunsringeri318.github.io/My_Family';
