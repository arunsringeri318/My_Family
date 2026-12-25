import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AcceptInvitePage } from './AcceptInvitePage';

const INVITATION_ID = 'inviteDoc1234567890ab';

const mocks = vi.hoisted(() => ({
  acceptInvitation: vi.fn(),
  refreshMembership: vi.fn(),
  signOut: vi.fn(),
  authState: {
    configured: true,
    user: { uid: 'uid-1', email: 'invitee@example.test', emailVerified: true } as {
      uid: string;
      email: string;
      emailVerified: boolean;
    } | null,
    membership: null as {
      status: string;
      familyId?: string;
      family?: { name: string };
    } | null,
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
  acceptInvitation: mocks.acceptInvitation,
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

function renderAccept() {
  return render(
    <MemoryRouter initialEntries={[`/accept-invite?invitation=${INVITATION_ID}`]}>
      <Routes>
        <Route path="/accept-invite" element={<AcceptInvitePage />} />
        <Route path="/" element={<div>Family home destination</div>} />
        <Route path="/signin" element={<div>Sign in destination</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('AcceptInvitePage', () => {
  beforeEach(() => {
    mocks.acceptInvitation.mockReset();
    mocks.refreshMembership.mockReset();
    mocks.authState.user = { uid: 'uid-1', email: 'invitee@example.test', emailVerified: true };
    mocks.authState.membership = null;
    mocks.authState.loading = false;
    mocks.authState.membershipLoading = false;
    mocks.authState.refreshMembership = mocks.refreshMembership;
    mocks.authState.signOut = mocks.signOut;
  });

  it('accepts the invitation with the URL id, refreshes access and opens the family home', async () => {
    mocks.acceptInvitation.mockResolvedValue({ familyId: 'family-b' });
    mocks.refreshMembership.mockResolvedValue({ status: 'active' });
    const user = userEvent.setup();
    renderAccept();

    expect(screen.getByText('invitee@example.test')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /accept invitation/i }));

    expect(await screen.findByText('Family home destination')).toBeInTheDocument();
    expect(mocks.acceptInvitation).toHaveBeenCalledWith(INVITATION_ID);
    expect(mocks.refreshMembership).toHaveBeenCalledTimes(1);
  });

  it('shows the server error and does not navigate when the invitation is expired', async () => {
    mocks.acceptInvitation.mockRejectedValue(
      new Error('This invitation has expired. Ask an owner or admin to resend it.'),
    );
    const user = userEvent.setup();
    renderAccept();

    await user.click(screen.getByRole('button', { name: /accept invitation/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/has expired/i);
    expect(mocks.refreshMembership).not.toHaveBeenCalled();
    expect(screen.queryByText('Family home destination')).not.toBeInTheDocument();
  });

  it('asks a signed-out visitor to sign in with the invited email first', () => {
    mocks.authState.user = null;
    renderAccept();

    expect(screen.getByText('Sign in to accept')).toBeInTheDocument();
    const signInLink = screen.getByRole('link', { name: /^sign in$/i });
    expect(signInLink.getAttribute('href')).toBe(
      `/signin?next=${encodeURIComponent(`/accept-invite?invitation=${INVITATION_ID}`)}`,
    );
    expect(screen.queryByRole('button', { name: /accept invitation/i })).not.toBeInTheDocument();
  });

  it('asks signed-in but unverified accounts to verify their email before accepting', () => {
    mocks.authState.user = { uid: 'uid-1', email: 'invitee@example.test', emailVerified: false };
    renderAccept();

    expect(screen.getByText(/Verify your email address/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /accept invitation/i })).not.toBeInTheDocument();
    expect(mocks.acceptInvitation).not.toHaveBeenCalled();
  });

  it('lets an already signed-in member of another family accept the invitation and switch families', async () => {
    mocks.authState.membership = {
      status: 'active',
      familyId: 'family-a',
      family: { name: 'Other Family' },
    };
    mocks.acceptInvitation.mockResolvedValue({ familyId: 'family-b' });
    mocks.refreshMembership.mockResolvedValue({ status: 'active' });
    const user = userEvent.setup();
    renderAccept();

    expect(screen.getByText(/signed in to/i)).toBeInTheDocument();
    expect(screen.getByText('Other Family')).toBeInTheDocument();
    const acceptButton = screen.getByRole('button', { name: /accept invitation/i });
    expect(acceptButton).toBeInTheDocument();

    await user.click(acceptButton);

    expect(await screen.findByText('Family home destination')).toBeInTheDocument();
    expect(mocks.acceptInvitation).toHaveBeenCalledWith(INVITATION_ID);
    expect(mocks.refreshMembership).toHaveBeenCalledTimes(1);
  });

  it('explains when the account already belongs to the invited family', async () => {
    mocks.authState.membership = {
      status: 'active',
      familyId: 'family-b',
      family: { name: 'Inviting Family' },
    };
    mocks.acceptInvitation.mockRejectedValue(
      new Error('You are already an active member of this family.'),
    );
    mocks.refreshMembership.mockResolvedValue({ status: 'active' });
    const user = userEvent.setup();
    renderAccept();

    await user.click(screen.getByRole('button', { name: /accept invitation/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/already an active member/i);
    expect(screen.getByRole('button', { name: /already a member/i })).toBeInTheDocument();
  });
});
