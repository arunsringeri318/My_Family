import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SignUpPage } from './SignUpPage';

const { createUserMock, googlePopupMock, googleRedirectMock, redirectResultMock, authInstance } = vi.hoisted(() => ({
  createUserMock: vi.fn(),
  googlePopupMock: vi.fn(),
  googleRedirectMock: vi.fn(),
  redirectResultMock: vi.fn(),
  authInstance: { currentUser: null },
}));

vi.mock('firebase/auth', () => ({
  createUserWithEmailAndPassword: createUserMock,
  sendEmailVerification: vi.fn(),
  GoogleAuthProvider: class {
    setCustomParameters = vi.fn();
  },
  signInWithPopup: googlePopupMock,
  signInWithRedirect: googleRedirectMock,
  getRedirectResult: redirectResultMock,
}));

vi.mock('@/lib/firebase', () => ({
  getFirebaseAuth: () => authInstance,
}));

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    actionCodeSettings: () => ({ url: 'http://localhost/auth/action', handleCodeInApp: true }),
  };
});

function renderSignUp(entry = '/signup') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/signup" element={<SignUpPage />} />
        <Route path="/onboarding" element={<div>Onboarding destination</div>} />
        <Route path="/accept-invite" element={<div>Invitation destination</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('SignUpPage', () => {
  beforeEach(() => {
    createUserMock.mockReset();
    googlePopupMock.mockReset();
    googleRedirectMock.mockReset();
    redirectResultMock.mockReset();
    redirectResultMock.mockResolvedValue(null);
  });

  it('creates a new account with Google and continues to onboarding', async () => {
    googlePopupMock.mockResolvedValue({ user: { uid: 'google-1' } });
    const user = userEvent.setup();
    renderSignUp();

    await user.click(screen.getByRole('button', { name: /continue with google/i }));

    expect(await screen.findByText('Onboarding destination')).toBeInTheDocument();
    expect(googlePopupMock).toHaveBeenCalledTimes(1);
    expect(createUserMock).not.toHaveBeenCalled();
  });

  it('returns an invited Google user to the invitation link', async () => {
    googlePopupMock.mockResolvedValue({ user: { uid: 'google-1' } });
    const user = userEvent.setup();
    renderSignUp('/signup?next=%2Faccept-invite%3Finvitation%3Dinv-1');

    await user.click(screen.getByRole('button', { name: /continue with google/i }));

    expect(await screen.findByText('Invitation destination')).toBeInTheDocument();
  });

  it('falls back to a redirect when the Google popup is blocked', async () => {
    googlePopupMock.mockRejectedValue({ code: 'auth/popup-blocked' });
    googleRedirectMock.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderSignUp();

    await user.click(screen.getByRole('button', { name: /continue with google/i }));

    expect(googleRedirectMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Onboarding destination')).not.toBeInTheDocument();
  });

  it('still validates the email form before calling Firebase', async () => {
    const user = userEvent.setup();
    renderSignUp();

    await user.type(screen.getByLabelText('Email address'), 'not-an-email');
    await user.type(screen.getByLabelText('Password'), 'short');
    await user.type(screen.getByLabelText('Confirm password'), 'different');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(createUserMock).not.toHaveBeenCalled();
  });
});
