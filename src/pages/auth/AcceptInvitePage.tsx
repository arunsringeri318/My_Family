import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, LogIn, Mail, ShieldCheck, UserCheck, UserX } from 'lucide-react';
import { AuthCard, AuthLayout } from '@/components/AuthLayout';
import { Alert, Button, FullPageLoader, Spinner } from '@/components/ui';
import { EmailVerificationNotice } from '@/features/auth/EmailVerificationNotice';
import { useAuth } from '@/features/auth/auth-context';
import { acceptInvitation as acceptInvitationAction } from '@/lib/family-client';
import { getErrorMessage } from '@/lib/errors';

export function AcceptInvitePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user, membership, loading, membershipLoading, refreshMembership, signOut } = useAuth();

  const invitationId = searchParams.get('invitation');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);

  const nextPath = `${location.pathname}${location.search}`;

  async function handleAccept() {
    setError(null);
    setSubmitting(true);
    try {
      await acceptInvitationAction(invitationId ?? null);
      await refreshMembership();
      navigate('/', { replace: true, state: { justJoined: true } });
    } catch (caught) {
      setError(getErrorMessage(caught, 'We could not accept this invitation. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAlreadyMember() {
    setError(null);
    setSubmitting(true);
    try {
      const refreshed = await refreshMembership();
      if (refreshed?.status === 'active') {
        navigate('/', { replace: true });
      } else {
        setError('No active family access was found for this account yet. Accept the invitation first.');
      }
    } catch (caught) {
      setError(getErrorMessage(caught, 'We could not refresh your access. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSwitchAccount() {
    setSwitching(true);
    await signOut();
    setSwitching(false);
  }

  if (loading) return <FullPageLoader label="Checking your invitation…" />;

  if (!user) {
    return (
      <AuthLayout>
        <AuthCard
          icon={Mail}
          title="Sign in to accept"
          description="Open the invitation link from your email, or sign in with the email address that was invited."
        >
          <div className="space-y-3">
            <Link
              to={`/signin?next=${encodeURIComponent(nextPath)}`}
              className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-brand-gradient px-4 text-sm font-bold text-white"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              Sign in
            </Link>
            <Link
              to={`/signup?next=${encodeURIComponent(nextPath)}`}
              className="flex min-h-12 items-center justify-center rounded-2xl border border-line-strong bg-surface px-4 text-sm font-bold text-ink hover:bg-surface-2"
            >
              Create an account
            </Link>
            <p className="pt-1 text-center text-xs leading-relaxed text-muted">
              Use the same email address the family owner or admin invited. Invitations are personal and can&apos;t be
              accepted by a different email.
            </p>
          </div>
        </AuthCard>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <AuthCard
        icon={UserCheck}
        title="You’ve been invited"
        description="Accept the invitation to join your family’s private space."
      >
        <div className="space-y-4">
          {membershipLoading && (
            <div className="flex items-center gap-2 text-sm text-muted">
              <Spinner className="h-4 w-4" />
              Checking your current access…
            </div>
          )}

          {error && (
            <Alert tone="error">
              {error}
              <div className="mt-3">
                <Button variant="secondary" size="sm" onClick={handleAlreadyMember} loading={submitting} disabled={submitting}>
                  I’m already a member
                </Button>
              </div>
            </Alert>
          )}

          <div className="rounded-2xl border border-line bg-surface-2/70 px-4 py-3.5">
            <p className="text-xs font-bold tracking-wide text-muted uppercase">Signed in as</p>
            <p className="mt-1 truncate text-sm font-bold text-ink">{user.email}</p>
          </div>

          {membership?.status === 'active' && membership.familyId && (
            <div className="rounded-2xl border border-line bg-surface-2/70 px-4 py-3.5 text-xs leading-relaxed text-muted">
              You’re signed in to <strong className="font-bold text-ink-soft">{membership.family?.name ?? 'another family'}</strong>.
              Accepting this invitation will switch this account to the inviting family. Your sign-in and profile details
              stay the same.
              {membership.role === 'owner' && (
                <span className="mt-1.5 block">
                  You’re the Owner of that family. Switching leaves it without an Owner, so transfer ownership first if
                  another member needs to manage it.
                </span>
              )}
            </div>
          )}

          {user.emailVerified ? (
            <Button size="lg" className="w-full" onClick={handleAccept} loading={submitting} disabled={membershipLoading}>
              Accept invitation
              {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
            </Button>
          ) : (
            <EmailVerificationNotice next={nextPath} />
          )}

          {!invitationId && user.emailVerified && (
            <p className="flex items-start gap-1.5 text-xs leading-relaxed text-muted">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
              No invitation ID was found in this link, so we’ll use the newest pending invitation sent to this email
              address.
            </p>
          )}

          <div className="rounded-2xl border border-line px-4 py-3.5 text-xs leading-relaxed text-muted">
            Not the right email?{' '}
            <button
              type="button"
              onClick={handleSwitchAccount}
              disabled={switching || submitting}
              className="inline-flex items-center gap-1 rounded-lg font-bold text-brand-strong underline-offset-4 hover:underline disabled:opacity-60"
            >
              <UserX className="h-3.5 w-3.5" aria-hidden="true" />
              {switching ? 'Signing out…' : 'Use a different account'}
            </button>
          </div>
        </div>
      </AuthCard>
    </AuthLayout>
  );
}
