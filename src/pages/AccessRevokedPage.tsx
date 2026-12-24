import { useNavigate } from 'react-router-dom';
import { LogOut, UserX } from 'lucide-react';
import { GuardShell } from '@/components/AppShell';
import { LogoMark } from '@/components/Logo';
import { Button, Card } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';

export function AccessRevokedPage() {
  const navigate = useNavigate();
  const { user, membership, signOut } = useAuth();

  const removed = membership?.status === 'removed';
  const title = removed ? 'Your family access was removed' : 'Your family access is paused';
  const description = removed
    ? 'A family owner or admin removed this account’s access. If you need to rejoin, ask them to send you a fresh invitation to this email address.'
    : 'A family owner or admin has disabled this account for now. Ask them to restore your access when it’s convenient.';

  async function handleSignOut() {
    await signOut();
    navigate('/signin', { replace: true });
  }

  return (
    <GuardShell>
      <Card className="p-6 sm:p-8">
        <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-danger-soft text-danger">
          <UserX className="h-5.5 w-5.5" aria-hidden="true" />
        </div>
        <h1 className="text-balance text-2xl font-extrabold tracking-tight text-ink">{title}</h1>
        <p className="mt-2 text-pretty text-sm leading-relaxed text-muted">{description}</p>

        <div className="mt-5 rounded-2xl border border-line bg-surface-2/60 px-4 py-3">
          <p className="text-xs font-bold tracking-wide text-muted uppercase">Signed in as</p>
          <p className="mt-1 truncate text-sm font-bold text-ink">{user?.email}</p>
        </div>

        <div className="mt-6 space-y-3">
          <Button variant="secondary" size="lg" className="w-full" onClick={handleSignOut}>
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </Button>
          <p className="text-center text-xs leading-relaxed text-muted">
            If you’ve received a new invitation, open the link in that email to rejoin.
          </p>
        </div>

        <div className="mt-8 flex justify-center opacity-80">
          <LogoMark className="h-8 w-8 rounded-xl" />
        </div>
      </Card>
    </GuardShell>
  );
}
