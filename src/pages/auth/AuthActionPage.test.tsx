import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthActionPage } from './AuthActionPage';

const mocks = vi.hoisted(() => ({
  applyActionCode: vi.fn(),
  verifyPasswordResetCode: vi.fn(),
  confirmPasswordReset: vi.fn(),
  refreshUser: vi.fn(),
  authInstance: { name: 'auth' },
  authState: {
    user: { uid: 'u1', email: 'asha@example.com', emailVerified: false } as {
      uid: string;
      email: string;
      emailVerified: boolean;
    } | null,
  },
}));

vi.mock('firebase/auth', () => ({
  applyActionCode: mocks.applyActionCode,
  verifyPasswordResetCode: mocks.verifyPasswordResetCode,
  confirmPasswordReset: mocks.confirmPasswordReset,
}));

vi.mock('@/lib/firebase', () => ({ getFirebaseAuth: () => mocks.authInstance }));

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({ user: mocks.authState.user, refreshUser: mocks.refreshUser }),
}));

function renderAt(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/auth/action" element={<AuthActionPage />} />
        <Route path="/onboarding" element={<div>Onboarding destination</div>} />
        <Route path="/signin" element={<div>Sign in destination</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('AuthActionPage', () => {
  beforeEach(() => {
    mocks.applyActionCode.mockReset();
    mocks.verifyPasswordResetCode.mockReset();
    mocks.confirmPasswordReset.mockReset();
    mocks.refreshUser.mockReset();
    mocks.authState.user = { uid: 'u1', email: 'asha@example.com', emailVerified: false };
  });

  it('applies an email verification code, refreshes the user and continues', async () => {
    mocks.applyActionCode.mockResolvedValue(undefined);
    mocks.refreshUser.mockResolvedValue({ uid: 'u1', emailVerified: true });
    const user = userEvent.setup();
    renderAt('/auth/action?mode=verifyEmail&oobCode=verify-code&next=%2Fonboarding');

    expect(await screen.findByText('Email verified')).toBeInTheDocument();
    expect(mocks.applyActionCode).toHaveBeenCalledTimes(1);
    expect(mocks.applyActionCode).toHaveBeenCalledWith(mocks.authInstance, 'verify-code');
    expect(mocks.refreshUser).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /continue/i }));
    expect(await screen.findByText('Onboarding destination')).toBeInTheDocument();
  });

  it('shows a reset form, validates the new password and confirms the reset', async () => {
    mocks.verifyPasswordResetCode.mockResolvedValue('asha@example.com');
    mocks.confirmPasswordReset.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderAt('/auth/action?mode=resetPassword&oobCode=reset-code&next=%2Fonboarding');

    expect(await screen.findByText('Choose a new password')).toBeInTheDocument();
    expect(screen.getByText(/asha@example.com/)).toBeInTheDocument();

    await user.type(screen.getByLabelText('New password'), 'short');
    await user.type(screen.getByLabelText('Confirm new password'), 'different');
    await user.click(screen.getByRole('button', { name: /save new password/i }));
    expect(await screen.findByText(/at least 8 characters/i)).toBeInTheDocument();
    expect(mocks.confirmPasswordReset).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('New password'));
    await user.clear(screen.getByLabelText('Confirm new password'));
    await user.type(screen.getByLabelText('New password'), 'NewFamily2026');
    await user.type(screen.getByLabelText('Confirm new password'), 'NewFamily2026');
    await user.click(screen.getByRole('button', { name: /save new password/i }));

    expect(await screen.findByText('Password updated')).toBeInTheDocument();
    expect(mocks.confirmPasswordReset).toHaveBeenCalledWith(mocks.authInstance, 'reset-code', 'NewFamily2026');
    expect(screen.getByRole('link', { name: /go to sign in/i }).getAttribute('href')).toBe(
      `/signin?next=${encodeURIComponent('/onboarding')}`,
    );
  });

  it('explains an expired or already-used link and offers a way forward', async () => {
    mocks.applyActionCode.mockRejectedValue({ code: 'auth/expired-action-code' });
    renderAt('/auth/action?mode=verifyEmail&oobCode=old-code&next=%2Fonboarding');

    expect(await screen.findByText('This link didn’t work')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/expired/i);
    expect(screen.getByRole('link', { name: /go to sign in/i }).getAttribute('href')).toBe(
      `/signin?next=${encodeURIComponent('/onboarding')}`,
    );
    expect(mocks.refreshUser).not.toHaveBeenCalled();
  });

  it('asks a signed-out visitor who already verified to sign in', async () => {
    mocks.applyActionCode.mockResolvedValue(undefined);
    mocks.refreshUser.mockResolvedValue(null);
    mocks.authState.user = null;
    renderAt('/auth/action?mode=verifyEmail&oobCode=verify-code&next=%2Fonboarding');

    expect(await screen.findByText('Email verified')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /sign in to continue/i }).getAttribute('href')).toBe(
      `/signin?next=${encodeURIComponent('/onboarding')}`,
    );
  });
});
