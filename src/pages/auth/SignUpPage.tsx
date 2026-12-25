import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { createUserWithEmailAndPassword, sendEmailVerification } from 'firebase/auth';
import { ArrowRight, UserPlus } from 'lucide-react';
import { AuthCard, AuthLayout } from '@/components/AuthLayout';
import { GoogleSignInButton } from '@/features/auth/GoogleSignInButton';
import { Alert, Button, Field, Input, PasswordInput } from '@/components/ui';
import { actionCodeSettings, safeNextPath } from '@/lib/api';
import { getAuthErrorMessage } from '@/lib/errors';
import { googleRedirectError, signInWithGoogle } from '@/lib/google-auth';
import { getFirebaseAuth } from '@/lib/firebase';
import { normalizeEmail, validateEmail, validatePassword } from '@/lib/validation';

interface FieldErrors {
  email?: string;
  password?: string;
  confirm?: string;
}

export function SignUpPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const next = safeNextPath(searchParams.get('next'));

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const busy = submitting || googleBusy;

  const nextQuery = next ? `?next=${encodeURIComponent(next)}` : '';
  // New accounts land on onboarding (verification gate + family creation)
  // unless they came from an invitation link.
  const destination = next ?? '/onboarding';

  useEffect(() => {
    let active = true;
    void googleRedirectError(
      getFirebaseAuth(),
      'We could not sign you up with Google. Please try another way.',
    ).then((message) => {
      if (active && message) setFormError(message);
    });
    return () => {
      active = false;
    };
  }, []);

  async function handleGoogleSignIn() {
    if (busy) return;
    setFormError(null);
    setFieldErrors({});
    setGoogleBusy(true);
    try {
      const outcome = await signInWithGoogle(getFirebaseAuth());
      if (outcome === 'signed-in') navigate(destination, { replace: true });
    } catch (error) {
      setFormError(getAuthErrorMessage(error, 'We could not sign you up with Google. Please try another way.'));
    } finally {
      setGoogleBusy(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setFormError(null);
    const errors: FieldErrors = {};
    const emailError = validateEmail(email);
    if (emailError) errors.email = emailError;
    const passwordError = validatePassword(password);
    if (passwordError) errors.password = passwordError;
    if (confirm !== password) errors.confirm = 'The passwords do not match.';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      const normalized = normalizeEmail(email);
      const credential = await createUserWithEmailAndPassword(getFirebaseAuth(), normalized, password);
      try {
        await sendEmailVerification(credential.user, actionCodeSettings(destination));
      } catch (sendError) {
        // The account exists and is signed in; onboarding lets the person resend
        // the verification email and surfaces any delivery problem there.
        console.error('[auth] verification email failed to send', sendError);
      }
      navigate(destination, { replace: true });
    } catch (error) {
      setFormError(getAuthErrorMessage(error, 'We could not create your account. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <AuthCard
        icon={UserPlus}
        title="Create your family"
        description="Start by creating the owner account. Verify your email, then set up your family space."
      >
        {formError && <Alert tone="error" className="mb-4">{formError}</Alert>}

        <GoogleSignInButton onClick={() => void handleGoogleSignIn()} loading={googleBusy} disabled={submitting} />

        <div className="my-5 flex items-center gap-3" aria-hidden="true">
          <span className="h-px flex-1 bg-line" />
          <span className="text-xs font-bold tracking-wide text-muted uppercase">or sign up with email</span>
          <span className="h-px flex-1 bg-line" />
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <Field label="Email address" htmlFor="signup-email" error={fieldErrors.email}>
            <Input
              id="signup-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? 'signup-email-error' : undefined}
              disabled={busy}
            />
          </Field>

          <Field
            label="Password"
            htmlFor="signup-password"
            error={fieldErrors.password}
            hint="At least 8 characters, including a letter and a number."
          >
            <PasswordInput
              id="signup-password"
              name="new-password"
              autoComplete="new-password"
              placeholder="Create a strong password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={fieldErrors.password ? 'signup-password-error' : 'signup-password-hint'}
              disabled={busy}
            />
          </Field>

          <Field label="Confirm password" htmlFor="signup-confirm" error={fieldErrors.confirm}>
            <PasswordInput
              id="signup-confirm"
              name="confirm-password"
              autoComplete="new-password"
              placeholder="Type it once more"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              aria-invalid={Boolean(fieldErrors.confirm)}
              aria-describedby={fieldErrors.confirm ? 'signup-confirm-error' : undefined}
              disabled={busy}
            />
          </Field>

          <Button type="submit" size="lg" className="w-full" loading={submitting} disabled={googleBusy}>
            Create account
            {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
          </Button>
        </form>

        <div className="mt-6 border-t border-line pt-5 text-center text-sm text-muted">
          Already have an account?{' '}
          <Link
            to={`/signin${nextQuery}`}
            className="rounded-lg font-bold text-brand-strong underline-offset-4 hover:underline"
          >
            Sign in
          </Link>
        </div>
      </AuthCard>
    </AuthLayout>
  );
}
