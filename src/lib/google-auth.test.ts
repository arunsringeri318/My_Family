import { beforeEach, describe, expect, it, vi } from 'vitest';
import { googleRedirectError, signInWithGoogle } from './google-auth';

const mocks = vi.hoisted(() => ({
  providerCtor: vi.fn(),
  setCustomParameters: vi.fn(),
  signInWithPopup: vi.fn(),
  signInWithRedirect: vi.fn(),
  getRedirectResult: vi.fn(),
  auth: { name: 'auth' },
}));

vi.mock('firebase/auth', () => ({
  GoogleAuthProvider: class {
    constructor() {
      mocks.providerCtor();
    }
    setCustomParameters = mocks.setCustomParameters;
  },
  signInWithPopup: mocks.signInWithPopup,
  signInWithRedirect: mocks.signInWithRedirect,
  getRedirectResult: mocks.getRedirectResult,
}));

describe('signInWithGoogle', () => {
  beforeEach(() => {
    mocks.providerCtor.mockReset();
    mocks.setCustomParameters.mockReset();
    mocks.signInWithPopup.mockReset();
    mocks.signInWithRedirect.mockReset();
    mocks.getRedirectResult.mockReset();
  });

  it('opens the Google account chooser in a popup', async () => {
    mocks.signInWithPopup.mockResolvedValue({ user: { uid: 'google-1' } });

    await expect(signInWithGoogle(mocks.auth as never)).resolves.toBe('signed-in');

    expect(mocks.providerCtor).toHaveBeenCalledTimes(1);
    expect(mocks.setCustomParameters).toHaveBeenCalledWith({ prompt: 'select_account' });
    expect(mocks.signInWithPopup).toHaveBeenCalledWith(mocks.auth, expect.anything());
    expect(mocks.signInWithRedirect).not.toHaveBeenCalled();
  });

  it('falls back to a full-page redirect when the popup is blocked', async () => {
    mocks.signInWithPopup.mockRejectedValue({ code: 'auth/popup-blocked' });
    mocks.signInWithRedirect.mockResolvedValue(undefined);

    await expect(signInWithGoogle(mocks.auth as never)).resolves.toBe('redirecting');

    expect(mocks.signInWithRedirect).toHaveBeenCalledWith(mocks.auth, expect.anything());
  });

  it('rethrows when the person closes the popup or Google refuses', async () => {
    mocks.signInWithPopup.mockRejectedValue({ code: 'auth/popup-closed-by-user' });

    await expect(signInWithGoogle(mocks.auth as never)).rejects.toMatchObject({
      code: 'auth/popup-closed-by-user',
    });
    expect(mocks.signInWithRedirect).not.toHaveBeenCalled();
  });
});

describe('googleRedirectError', () => {
  beforeEach(() => {
    mocks.getRedirectResult.mockReset();
  });

  it('returns null after a successful redirect result', async () => {
    mocks.getRedirectResult.mockResolvedValue({ user: { uid: 'google-1' } });

    await expect(googleRedirectError(mocks.auth as never, 'Fallback')).resolves.toBeNull();
    expect(mocks.getRedirectResult).toHaveBeenCalledWith(mocks.auth);
  });

  it('maps a redirect failure to a friendly message', async () => {
    mocks.getRedirectResult.mockRejectedValue({ code: 'auth/account-exists-with-different-credential' });

    await expect(googleRedirectError(mocks.auth as never, 'Fallback')).resolves.toMatch(/already exists/i);
  });

  it('uses the fallback for unknown redirect failures', async () => {
    mocks.getRedirectResult.mockRejectedValue({ code: 'auth/something-new' });

    await expect(googleRedirectError(mocks.auth as never, 'Fallback')).resolves.toBe('Fallback');
  });
});
