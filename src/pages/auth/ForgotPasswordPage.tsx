import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { sendPasswordResetEmail } from 'firebase/auth';
import { KeyRound, MailCheck } from 'lucide-react';
import { AuthCard, AuthLayout } from '@/components/AuthLayout';
import { Alert, Button, Field, Input } from '@/components/ui';
import { actionCodeSettings, safeNextPath } from '@/lib/api';
import { getAuthErrorMessage } from '@/lib/errors';
import { getFirebaseAuth } from '@/lib/firebase';
import { normalizeEmail, validateEmail } from '@/lib/validation';

export function ForgotPasswordPage() {
  const [searchParams] = useSearchParams();
  const next = safeNextPath(searchParams.get('next'));
  const nextQuery = next ? `?next=${encodeURIComponent(next)}` : '';

  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const error = validateEmail(email);
    setFieldError(error);
    if (error) return;

    setSubmitting(true);
    try {
      await sendPasswordResetEmail(getFirebaseAuth(), normalizeEmail(email), actionCodeSettings(next ?? '/'));
      setSent(true);
    } catch (caught) {
      const code = typeof caught === 'object' && caught !== null && 'code' in caught ? String(caught.code) : '';
      // Do not reveal whether an account exists for this address.
      if (code === 'auth/user-not-found') {
        setSent(true);
      } else {
        setFormError(getAuthErrorMessage(caught, 'We could not send the reset email. Please try again.'));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <AuthCard
        icon={sent ? MailCheck : KeyRound}
        title={sent ? 'Check your inbox' : 'Reset your password'}
        description={
          sent
            ? 'If an account exists for that email, a password reset link is on its way.'
            : 'Enter your email and we’ll send you a secure link to choose a new password.'
        }
      >
        {sent ? (
          <div className="space-y-4">
            <Alert tone="info">
              The link can only be used once and expires shortly. Check your spam folder if it doesn’t arrive within a
              few minutes.
            </Alert>
            <Link
              to={`/signin${nextQuery}`}
              className="flex min-h-12 items-center justify-center rounded-2xl border border-line-strong bg-surface px-4 text-sm font-bold text-ink transition-colors hover:bg-surface-2"
            >
              Back to sign in
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {formError && <Alert tone="error">{formError}</Alert>}
            <Field label="Email address" htmlFor="forgot-email" error={fieldError}>
              <Input
                id="forgot-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                aria-invalid={Boolean(fieldError)}
                aria-describedby={fieldError ? 'forgot-email-error' : undefined}
                disabled={submitting}
              />
            </Field>
            <Button type="submit" size="lg" className="w-full" loading={submitting}>
              Send reset link
            </Button>
            <Link
              to={`/signin${nextQuery}`}
              className="block rounded-xl py-2 text-center text-sm font-bold text-brand-strong underline-offset-4 hover:underline"
            >
              Back to sign in
            </Link>
          </form>
        )}
      </AuthCard>
    </AuthLayout>
  );
}
