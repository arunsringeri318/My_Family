import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SignInPage } from './SignInPage';

const { signInMock, googlePopupMock, googleRedirectMock, redirectResultMock, authInstance } = vi.hoisted(() => ({
  signInMock: vi.fn(),
  googlePopupMock: vi.fn(),
  googleRedirectMock: vi.fn(),
  redirectResultMock: vi.fn(),
  authInstance: { currentUser: null },
}));

vi.mock('firebase/auth', () => ({
  signInWithEmailAndPassword: signInMock,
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

function renderSignIn() {
  return render(
    <MemoryRouter initialEntries={['/signin?next=%2Fsettings']}>
      <Routes>
        <Route path="/signin" element={<SignInPage />} />
        <Route path="/settings" element={<div>Settings destination</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('SignInPage', () => {
  beforeEach(() => {
    signInMock.mockReset();
    googlePopupMock.mockReset();
    googleRedirectMock.mockReset();
    redirectResultMock.mockReset();
    redirectResultMock.mockResolvedValue(null);
  });

  it('validates fields before calling Firebase Auth', async () => {
    const user = userEvent.setup();
    renderSignIn();

    await user.type(screen.getByLabelText('Email address'), 'not-an-email');
    await user.type(screen.getByLabelText('Password'), 'x');
    await user.click(screen.getByRole('button', { name: /^sign in$/i }));

    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(signInMock).not.toHaveBeenCalled();
  });

  it('signs in with a normalized email and honours the safe next path', async () => {
    signInMock.mockResolvedValue({ user: { uid: 'u1' } });
    const user = userEvent.setup();
    renderSignIn();

    await user.type(screen.getByLabelText('Email address'), '  Asha@Example.COM ');
    await user.type(screen.getByLabelText('Password'), 'Family2026');
    await user.click(screen.getByRole('button', { name: /^sign in$/i }));

    expect(await screen.findByText('Settings destination')).toBeInTheDocument();
    expect(signInMock).toHaveBeenCalledWith(authInstance, 'asha@example.com', 'Family2026');
  });

  it('shows a friendly error when credentials are wrong', async () => {
    signInMock.mockRejectedValue({ code: 'auth/invalid-credential' });
    const user = userEvent.setup();
    renderSignIn();

    await user.type(screen.getByLabelText('Email address'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), 'WrongPass1');
    await user.click(screen.getByRole('button', { name: /^sign in$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/do not match/i);
    expect(screen.queryByText('Settings destination')).not.toBeInTheDocument();
  });

  it('ignores an external next URL and stays on the app origin', async () => {
    signInMock.mockResolvedValue({ user: { uid: 'u1' } });
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/signin?next=https%3A%2F%2Fevil.example%2Fsteal']}>
        <Routes>
          <Route path="/signin" element={<SignInPage />} />
          <Route path="/" element={<div>Family home</div>} />
        </Routes>
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText('Email address'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), 'Family2026');
    await user.click(screen.getByRole('button', { name: /^sign in$/i }));

    expect(await screen.findByText('Family home')).toBeInTheDocument();
  });

  it('signs in with Google and returns to the safe next path', async () => {
    googlePopupMock.mockResolvedValue({ user: { uid: 'google-1' } });
    const user = userEvent.setup();
    renderSignIn();

    await user.click(screen.getByRole('button', { name: /continue with google/i }));

    expect(await screen.findByText('Settings destination')).toBeInTheDocument();
    expect(googlePopupMock).toHaveBeenCalledTimes(1);
    expect(signInMock).not.toHaveBeenCalled();
  });

  it('shows a friendly message when the Google popup is closed', async () => {
    googlePopupMock.mockRejectedValue({ code: 'auth/popup-closed-by-user' });
    const user = userEvent.setup();
    renderSignIn();

    await user.click(screen.getByRole('button', { name: /continue with google/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/google sign-in was cancelled/i);
    expect(screen.queryByText('Settings destination')).not.toBeInTheDocument();
  });

  it('surfaces an error left by a Google redirect sign-in', async () => {
    redirectResultMock.mockRejectedValue({ code: 'auth/account-exists-with-different-credential' });
    renderSignIn();

    expect(await screen.findByRole('alert')).toHaveTextContent(/already exists/i);
  });

  it('toggles password visibility without submitting', async () => {
    const user = userEvent.setup();
    renderSignIn();

    const password = screen.getByLabelText('Password');
    expect(password).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: /show password/i }));
    expect(password).toHaveAttribute('type', 'text');
    expect(signInMock).not.toHaveBeenCalled();
  });
});
