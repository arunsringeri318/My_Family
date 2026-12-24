import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ArrowRight, HousePlus, MailCheck, ShieldCheck, UsersRound } from 'lucide-react';
import { AuthCard, AuthLayout } from '@/components/AuthLayout';
import { Alert, Button, Field, Input } from '@/components/ui';
import { EmailVerificationNotice } from '@/features/auth/EmailVerificationNotice';
import { useAuth } from '@/features/auth/auth-context';
import { invokeFunction } from '@/lib/api';
import { getErrorMessage } from '@/lib/errors';
import { validateFamilyName } from '@/lib/validation';

const STARTER_FAMILY_NAME = 'My Family';

export function OnboardingPage() {
  const navigate = useNavigate();
  const { user, membership, refreshMembership, signOut } = useAuth();
  const [familyName, setFamilyName] = useState(STARTER_FAMILY_NAME);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  if (membership?.status === 'active') return <Navigate to="/" replace />;

  async function handleSignOut() {
    setSigningOut(true);
    await signOut();
    navigate('/signin', { replace: true });
  }

  if (user && !user.emailVerified) {
    return (
      <AuthLayout>
        <AuthCard
          icon={MailCheck}
          title="Verify your email first"
          description="Your account is ready. One quick step — confirm this email address is yours before creating your family space."
        >
          <div className="space-y-4">
            <EmailVerificationNotice next="/onboarding" />
            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="mx-auto block rounded-lg text-xs font-bold text-brand-strong underline-offset-4 hover:underline disabled:opacity-60"
            >
              {signingOut ? 'Signing out…' : 'Use another account'}
            </button>
          </div>
        </AuthCard>
      </AuthLayout>
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const result = validateFamilyName(familyName);
    if (!result.ok) {
      setFieldError(result.error);
      return;
    }
    setFieldError(null);

    setSubmitting(true);
    try {
      await invokeFunction('bootstrapFamily', { familyName: result.value });
      const refreshed = await refreshMembership();
      if (!refreshed || refreshed.status !== 'active') {
        setFormError('Your family was created, but we could not load it yet. Please try again.');
        return;
      }
      navigate('/', { replace: true, state: { justJoined: true } });
    } catch (error) {
      setFormError(getErrorMessage(error, 'We could not create your family. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <AuthCard
        icon={HousePlus}
        title="Create your family space"
        description="This is your private home on My Family. You’ll be its owner and can invite everyone else once it exists."
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          {formError && <Alert tone="error">{formError}</Alert>}

          <Field
            label="Family name"
            htmlFor="family-name"
            error={fieldError}
            hint="Most families keep “My Family”. You can change it later in Settings."
          >
            <Input
              id="family-name"
              name="familyName"
              autoComplete="organization"
              maxLength={80}
              value={familyName}
              onChange={(event) => setFamilyName(event.target.value)}
              aria-invalid={Boolean(fieldError)}
              aria-describedby={fieldError ? 'family-name-error' : 'family-name-hint'}
              disabled={submitting}
            />
          </Field>

          <div className="grid gap-2.5 rounded-2xl border border-line bg-surface-2/60 p-4 text-xs leading-relaxed text-muted sm:grid-cols-2">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
              <span>
                <strong className="block font-bold text-ink">Private by default</strong>
                Only invited, active accounts can see your family.
              </span>
            </div>
            <div className="flex items-start gap-2.5">
              <UsersRound className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
              <span>
                <strong className="block font-bold text-ink">Built for 11+ people</strong>
                Start with your login, then add profiles and invitations.
              </span>
            </div>
          </div>

          <Button type="submit" size="lg" className="w-full" loading={submitting}>
            Create our family
            {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
          </Button>
        </form>

        <div className="mt-6 flex flex-col gap-2 border-t border-line pt-5 text-center text-xs text-muted sm:flex-row sm:items-center sm:justify-between sm:text-left">
          <span className="truncate">
            Signed in as <strong className="font-bold text-ink-soft">{user?.email}</strong>
          </span>
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut || submitting}
            className="shrink-0 self-center rounded-lg font-bold text-brand-strong underline-offset-4 hover:underline disabled:opacity-60"
          >
            {signingOut ? 'Signing out…' : 'Use another account'}
          </button>
        </div>
      </AuthCard>
    </AuthLayout>
  );
}
