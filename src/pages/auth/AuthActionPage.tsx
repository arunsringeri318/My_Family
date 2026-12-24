import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  applyActionCode,
  confirmPasswordReset,
  verifyPasswordResetCode,
  type Auth,
} from 'firebase/auth';
import { ArrowRight, CheckCircle2, KeyRound, MailCheck, ShieldAlert } from 'lucide-react';
import { AuthCard, AuthLayout } from '@/components/AuthLayout';
import { Alert, Button, Field, FullPageLoader, PasswordInput } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { safeNextPath } from '@/lib/api';
import { getAuthErrorMessage } from '@/lib/errors';
import { getFirebaseAuth } from '@/lib/firebase';
import { validatePassword } from '@/lib/validation';

type Phase = 'working' | 'verifyDone' | 'recoverDone' | 'resetForm' | 'resetDone' | 'error' | 'idle' | 'unsupported';

function signInHref(next: string): string {
  return next && next !== '/' ? `/signin?next=${encodeURIComponent(next)}` : '/signin';
}

/**
 * Handles Firebase email action links (email verification, password reset and
 * email recovery). Links are generated with `handleCodeInApp: true`, so the
 * one-time oobCode arrives directly on this page.
 */
export function AuthActionPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, refreshUser } = useAuth();

  const mode = searchParams.get('mode') ?? '';
  const oobCode = searchParams.get('oobCode') ?? '';
  const next = safeNextPath(searchParams.get('next')) ?? '/';

  const [phase, setPhase] = useState<Phase>(oobCode ? 'working' : 'idle');
  const [error, setError] = useState<string | null>(null);
  const [resetEmail, setResetEmail] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ password?: string; confirm?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  const startedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!oobCode || startedRef.current === oobCode) return;
    startedRef.current = oobCode;
    const auth: Auth = getFirebaseAuth();

    const run = async () => {
      setError(null);
      try {
        if (mode === 'verifyEmail' || mode === 'recoverEmail') {
          await applyActionCode(auth, oobCode);
          await refreshUser();
          setPhase(mode === 'verifyEmail' ? 'verifyDone' : 'recoverDone');
        } else if (mode === 'resetPassword') {
          const email = await verifyPasswordResetCode(auth, oobCode);
          setResetEmail(email);
          setPhase('resetForm');
        } else {
          setPhase('unsupported');
        }
      } catch (caught) {
        setPhase('error');
        setError(
          getAuthErrorMessage(caught, 'This link is no longer valid or has expired. Request a new one and try again.'),
        );
      }
    };

    void run();
  }, [mode, oobCode, refreshUser]);

  async function handleReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const errors: { password?: string; confirm?: string } = {};
    const passwordError = validatePassword(newPassword);
    if (passwordError) errors.password = passwordError;
    if (confirmPassword !== newPassword) errors.confirm = 'The passwords do not match.';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      await confirmPasswordReset(getFirebaseAuth(), oobCode, newPassword);
      setPhase('resetDone');
      setNewPassword('');
      setConfirmPassword('');
    } catch (caught) {
      setError(
        getAuthErrorMessage(caught, 'We could not update your password. Request a new reset link and try again.'),
      );
    } finally {
      setSubmitting(false);
    }
  }

  function goNext() {
    navigate(next, { replace: true });
  }

  const continueLink = user ? (
    <Button size="lg" className="w-full" onClick={goNext}>
      Continue
      <ArrowRight className="h-4 w-4" aria-hidden="true" />
    </Button>
  ) : (
    <Link
      to={signInHref(next)}
      className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-brand-gradient px-4 text-sm font-bold text-white"
    >
      Sign in to continue
      <ArrowRight className="h-4 w-4" aria-hidden="true" />
    </Link>
  );

  if (phase === 'working') {
    return <FullPageLoader label="Checking your secure link…" />;
  }

  if (phase === 'resetForm') {
    return (
      <AuthLayout>
        <AuthCard
          icon={KeyRound}
          title="Choose a new password"
          description={resetEmail ? `Setting a new password for ${resetEmail}.` : 'Setting a new password for your account.'}
        >
          <form onSubmit={handleReset} noValidate className="space-y-4">
            {error && <Alert tone="error">{error}</Alert>}
            <Field
              label="New password"
              htmlFor="action-new-password"
              error={fieldErrors.password}
              hint="At least 8 characters, including a letter and a number."
            >
              <PasswordInput
                id="action-new-password"
                name="new-password"
                autoComplete="new-password"
                placeholder="Create a strong password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? 'action-new-password-error' : 'action-new-password-hint'}
                disabled={submitting}
              />
            </Field>
            <Field label="Confirm new password" htmlFor="action-confirm-password" error={fieldErrors.confirm}>
              <PasswordInput
                id="action-confirm-password"
                name="confirm-password"
                autoComplete="new-password"
                placeholder="Type it once more"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                aria-invalid={Boolean(fieldErrors.confirm)}
                aria-describedby={fieldErrors.confirm ? 'action-confirm-password-error' : undefined}
                disabled={submitting}
              />
            </Field>
            <Button type="submit" size="lg" className="w-full" loading={submitting}>
              Save new password
            </Button>
          </form>
        </AuthCard>
      </AuthLayout>
    );
  }

  if (phase === 'verifyDone') {
    return (
      <AuthLayout>
        <AuthCard
          icon={CheckCircle2}
          title="Email verified"
          description={
            user
              ? 'Thanks — your email address is confirmed. You can continue setting up your family space.'
              : 'Thanks — your email address is confirmed. Sign in to continue.'
          }
        >
          <div className="space-y-4">
            <Alert tone="success">Your account is now fully active.</Alert>
            {continueLink}
          </div>
        </AuthCard>
      </AuthLayout>
    );
  }

  if (phase === 'recoverDone') {
    return (
      <AuthLayout>
        <AuthCard
          icon={CheckCircle2}
          title="Email address restored"
          description="Your account is using your original email address again."
        >
          <div className="space-y-4">{continueLink}</div>
        </AuthCard>
      </AuthLayout>
    );
  }

  if (phase === 'resetDone') {
    return (
      <AuthLayout>
        <AuthCard
          icon={CheckCircle2}
          title="Password updated"
          description="Your new password is saved. Sign in with it to open your family space."
        >
          <div className="space-y-4">
            <Alert tone="success">You can now use your new password.</Alert>
            <Link
              to={signInHref(next)}
              className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-brand-gradient px-4 text-sm font-bold text-white"
            >
              Go to sign in
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </AuthCard>
      </AuthLayout>
    );
  }

  if (phase === 'error') {
    return (
      <AuthLayout>
        <AuthCard
          icon={ShieldAlert}
          title="This link didn’t work"
          description="Secure links expire quickly and can only be used once."
        >
          <div className="space-y-4">
            <Alert tone="error">{error}</Alert>
            <Link
              to={mode === 'resetPassword' ? '/forgot-password' : signInHref(next)}
              className="flex min-h-12 items-center justify-center rounded-2xl border border-line-strong bg-surface px-4 text-sm font-bold text-ink hover:bg-surface-2"
            >
              {mode === 'resetPassword' ? 'Request a new reset link' : 'Go to sign in'}
            </Link>
          </div>
        </AuthCard>
      </AuthLayout>
    );
  }

  if (phase === 'unsupported') {
    return (
      <AuthLayout>
        <AuthCard
          icon={ShieldAlert}
          title="Unsupported link"
          description="This kind of account link isn’t handled here. Use the latest email we sent you, or sign in normally."
        >
          <Link
            to={signInHref(next)}
            className="flex min-h-12 items-center justify-center rounded-2xl bg-brand-gradient px-4 text-sm font-bold text-white"
          >
            Go to sign in
          </Link>
        </AuthCard>
      </AuthLayout>
    );
  }

  // No oobCode in the URL: either someone opened /auth/action directly or
  // Firebase's hosted handler redirected here after completing the action.
  const completedReset = mode === 'resetPassword';
  const completedVerify = mode === 'verifyEmail';

  return (
    <AuthLayout>
      <AuthCard
        icon={completedVerify ? MailCheck : completedReset ? CheckCircle2 : ShieldAlert}
        title={completedVerify ? 'Email verified' : completedReset ? 'Password updated' : 'Open your email link'}
        description={
          completedVerify
            ? 'Your email address is confirmed. Sign in to continue.'
            : completedReset
              ? 'Your password was changed. Sign in with your new password.'
              : 'This page handles the secure links we email you for verification and password resets. Open the latest link from your inbox, or sign in normally.'
        }
      >
        <div className="space-y-4">
          {completedReset || !user ? (
            <Link
              to={signInHref(next)}
              className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-brand-gradient px-4 text-sm font-bold text-white"
            >
              Go to sign in
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          ) : (
            continueLink
          )}
        </div>
      </AuthCard>
    </AuthLayout>
  );
}
