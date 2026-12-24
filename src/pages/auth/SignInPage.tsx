import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { ArrowRight, LogIn } from 'lucide-react';
import { AuthCard, AuthLayout } from '@/components/AuthLayout';
import { Alert, Button, Field, Input, PasswordInput } from '@/components/ui';
import { safeNextPath } from '@/lib/api';
import { getAuthErrorMessage } from '@/lib/errors';
import { getFirebaseAuth } from '@/lib/firebase';
import { normalizeEmail, validateEmail } from '@/lib/validation';

export function SignInPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const next = safeNextPath(searchParams.get('next'));

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const nextQuery = next ? `?next=${encodeURIComponent(next)}` : '';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const errors: { email?: string; password?: string } = {};
    const emailError = validateEmail(email);
    if (emailError) errors.email = emailError;
    if (!password) errors.password = 'Enter your password.';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      await signInWithEmailAndPassword(getFirebaseAuth(), normalizeEmail(email), password);
      navigate(next ?? '/', { replace: true });
    } catch (error) {
      setFormError(getAuthErrorMessage(error, 'We could not sign you in. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <AuthCard
        icon={LogIn}
        title="Welcome back"
        description="Sign in with your own account to open your family’s private space."
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {formError && <Alert tone="error">{formError}</Alert>}

          <Field label="Email address" htmlFor="signin-email" error={fieldErrors.email}>
            <Input
              id="signin-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? 'signin-email-error' : undefined}
              disabled={submitting}
            />
          </Field>

          <Field label="Password" htmlFor="signin-password" error={fieldErrors.password}>
            <PasswordInput
              id="signin-password"
              name="password"
              autoComplete="current-password"
              placeholder="Your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={fieldErrors.password ? 'signin-password-error' : undefined}
              disabled={submitting}
            />
          </Field>

          <div className="flex justify-end">
            <Link
              to={`/forgot-password${nextQuery}`}
              className="rounded-lg text-sm font-bold text-brand-strong underline-offset-4 hover:underline"
            >
              Forgot password?
            </Link>
          </div>

          <Button type="submit" size="lg" className="w-full" loading={submitting}>
            Sign in
            {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
          </Button>
        </form>

        <div className="mt-6 border-t border-line pt-5 text-center text-sm text-muted">
          Starting fresh?{' '}
          <Link
            to={`/signup${nextQuery}`}
            className="rounded-lg font-bold text-brand-strong underline-offset-4 hover:underline"
          >
            Create your family
          </Link>
        </div>
      </AuthCard>
    </AuthLayout>
  );
}
