import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CloudOff, RefreshCw } from 'lucide-react';
import { GuardShell } from '@/components/AppShell';
import { Alert, Button, Card } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';

/** Shown when the signed-in user's family access could not be loaded. */
export function MembershipErrorPage() {
  const navigate = useNavigate();
  const { membershipError, refreshMembership, signOut } = useAuth();
  const [retrying, setRetrying] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  async function handleRetry() {
    setRetrying(true);
    setLocalError(null);
    try {
      const membership = await refreshMembership();
      if (!membership) {
        // No row exists: onboarding (or access-revoked) will handle the next route.
        navigate('/', { replace: true });
      }
    } catch {
      setLocalError('Still unable to reach the server. Check your connection and try again.');
    } finally {
      setRetrying(false);
    }
  }

  async function handleSignOut() {
    await signOut();
    navigate('/signin', { replace: true });
  }

  return (
    <GuardShell>
      <Card className="p-6 sm:p-8">
        <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-warning-soft text-warning">
          <CloudOff className="h-5.5 w-5.5" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink">We couldn’t load your family</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          You’re signed in, but your family access didn’t come through. This is usually a temporary connection issue.
        </p>
        {(localError ?? membershipError) && (
          <Alert tone="error" className="mt-4">
            {localError ?? membershipError}
          </Alert>
        )}
        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          <Button className="flex-1" onClick={handleRetry} loading={retrying}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Try again
          </Button>
          <Button variant="secondary" className="flex-1" onClick={handleSignOut}>
            Sign out
          </Button>
        </div>
      </Card>
    </GuardShell>
  );
}
