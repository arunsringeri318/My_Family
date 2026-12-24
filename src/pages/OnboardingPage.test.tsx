import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OnboardingPage } from './OnboardingPage';

const mocks = vi.hoisted(() => ({
  bootstrapFamily: vi.fn(),
  refreshMembership: vi.fn(),
  signOut: vi.fn(),
  authState: {
    configured: true,
    user: { uid: 'u1', email: 'owner@example.test', emailVerified: true } as {
      uid: string;
      email: string;
      emailVerified: boolean;
    } | null,
    membership: null as { status: string } | null,
    loading: false,
    membershipLoading: false,
    membershipError: null as string | null,
    refreshMembership: vi.fn(),
    refreshUser: vi.fn(),
    signOut: vi.fn(),
  },
}));

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => mocks.authState,
}));

vi.mock('@/lib/family-client', () => ({
  bootstrapFamily: mocks.bootstrapFamily,
}));

vi.mock('@/lib/api', () => ({
  actionCodeSettings: () => ({ url: 'http://localhost/auth/action', handleCodeInApp: true }),
}));

vi.mock('firebase/auth', () => ({
  sendEmailVerification: vi.fn(),
}));

vi.mock('@/lib/firebase', () => ({
  getFirebaseAuth: () => ({}),
}));

function renderOnboarding() {
  return render(
    <MemoryRouter initialEntries={['/onboarding']}>
      <Routes>
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route path="/" element={<div>Family home destination</div>} />
        <Route path="/signin" element={<div>Sign in destination</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('OnboardingPage', () => {
  beforeEach(() => {
    mocks.bootstrapFamily.mockReset();
    mocks.refreshMembership.mockReset();
    mocks.authState.user = { uid: 'u1', email: 'owner@example.test', emailVerified: true };
    mocks.authState.membership = null;
    mocks.authState.refreshMembership = mocks.refreshMembership;
    mocks.authState.signOut = mocks.signOut;
  });

  it('gates family creation behind email verification', () => {
    mocks.authState.user = { uid: 'u1', email: 'owner@example.test', emailVerified: false };
    renderOnboarding();

    expect(screen.getByText('Verify your email first')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /resend verification email/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /create our family/i })).not.toBeInTheDocument();
  });

  it('creates the family through the callable, refreshes access and opens home', async () => {
    mocks.bootstrapFamily.mockResolvedValue({ id: 'family-1', name: 'Our Family', currencyCode: 'INR', adultAgeThreshold: 18 });
    mocks.refreshMembership.mockResolvedValue({ status: 'active' });
    const user = userEvent.setup();
    renderOnboarding();

    const input = screen.getByLabelText('Family name');
    await user.clear(input);
    await user.type(input, '  Our   Family  ');
    await user.click(screen.getByRole('button', { name: /create our family/i }));

    expect(await screen.findByText('Family home destination')).toBeInTheDocument();
    expect(mocks.bootstrapFamily).toHaveBeenCalledWith('Our Family');
    expect(mocks.refreshMembership).toHaveBeenCalledTimes(1);
  });

  it('shows the server message when the account already belongs to a family', async () => {
    mocks.bootstrapFamily.mockRejectedValue(new Error('This account already belongs to a family.'));
    const user = userEvent.setup();
    renderOnboarding();

    await user.click(screen.getByRole('button', { name: /create our family/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/already belongs to a family/i);
    expect(mocks.refreshMembership).not.toHaveBeenCalled();
  });
});
