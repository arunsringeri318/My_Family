import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { sendPasswordResetEmail } from 'firebase/auth';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  ArrowRight,
  Check,
  KeyRound,
  LogOut,
  Mail,
  Monitor,
  Moon,
  Save,
  Settings2,
  ShieldCheck,
  Sun,
  Users,
} from 'lucide-react';
import { Alert, Badge, Button, Card, Field, Input, PageHeader } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { InstallAppCard } from '@/features/pwa/InstallAppCard';
import { useTheme, type ThemePreference } from '@/features/theme/theme-context';
import { actionCodeSettings } from '@/lib/api';
import { getAuthErrorMessage, getFirestoreErrorMessage } from '@/lib/errors';
import { ROLE_LABEL, formatDate, initialsFor } from '@/lib/format';
import { getFirebaseAuth, getFirebaseDb } from '@/lib/firebase';
import { validateFamilyName } from '@/lib/validation';
import { canManageAccess, type Family } from '@/types/domain';

const THEME_OPTIONS: Array<{ value: ThemePreference; label: string; icon: typeof Sun }> = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

export function SettingsPage() {
  const navigate = useNavigate();
  const { user, membership, signOut, refreshMembership } = useAuth();
  const { preference, setPreference } = useTheme();
  const [signingOut, setSigningOut] = useState(false);
  const [resetState, setResetState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [accountError, setAccountError] = useState<string | null>(null);
  const [familyMessage, setFamilyMessage] = useState<string | null>(null);

  const family = membership?.family;
  const role = membership?.role;
  const manager = canManageAccess(role);

  if (!user || !membership || !family || !role) return null;

  async function handleSignOut() {
    setSigningOut(true);
    await signOut();
    navigate('/signin', { replace: true });
  }

  async function handlePasswordReset() {
    if (!user?.email) return;
    setAccountError(null);
    setResetState('sending');
    try {
      await sendPasswordResetEmail(getFirebaseAuth(), user.email, actionCodeSettings('/settings'));
      setResetState('sent');
    } catch (error) {
      setAccountError(getAuthErrorMessage(error, 'We could not send the reset email. Please try again.'));
      setResetState('idle');
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        eyebrow="Your space"
        title="Settings"
        description="Your account, family details, appearance and who can access your family space."
      />

      {/* Account */}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-base font-extrabold text-accent">
              {initialsFor(user.email)}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold tracking-wide text-muted uppercase">Your account</p>
              <h2 className="mt-0.5 truncate text-lg font-extrabold text-ink" title={user.email ?? undefined}>
                {user.email}
              </h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <Badge tone={role === 'owner' ? 'brand' : role === 'admin' ? 'accent' : 'neutral'}>
                  {ROLE_LABEL[role]}
                </Badge>
                <span className="text-xs text-muted">Joined {formatDate(membership.joinedAt)}</span>
              </div>
            </div>
          </div>
          <Button variant="secondary" onClick={handleSignOut} loading={signingOut} className="shrink-0">
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </Button>
        </div>

        <div className="mt-5 rounded-2xl border border-line bg-surface-2/60 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
              <div>
                <p className="text-sm font-bold text-ink">Password &amp; security</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted">
                  We’ll email a secure, one-time link to {user.email} so you can choose a new password.
                </p>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={handlePasswordReset}
              loading={resetState === 'sending'}
              disabled={resetState === 'sent'}
              className="shrink-0"
            >
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              {resetState === 'sent' ? 'Reset email sent' : 'Email reset link'}
            </Button>
          </div>
          {accountError && (
            <Alert tone="error" className="mt-3">
              {accountError}
            </Alert>
          )}
          {resetState === 'sent' && (
            <Alert tone="success" className="mt-3">
              Check your inbox — the link will bring you back here to set a new password.
            </Alert>
          )}
        </div>
      </Card>

      {/* Family settings */}
      <Card className="p-5 sm:p-6">
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand-strong">
            <Settings2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold text-ink">Family details</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              Shared by everyone in {family.name}. Used for dashboard counts, reminders and expense defaults as more
              features arrive.
            </p>
          </div>
        </div>

        {familyMessage && (
          <Alert tone="success" className="mt-4">
            {familyMessage}
          </Alert>
        )}

        {!manager && (
          <Alert tone="info" className="mt-4">
            Only family owners and admins can change these settings. You can still view them here.
          </Alert>
        )}

        <FamilySettingsForm
          key={`${family.id}:${family.name}:${family.currencyCode}:${family.adultAgeThreshold}`}
          family={family}
          actorId={user.uid}
          canEdit={manager}
          onSaved={async (name) => {
            await refreshMembership();
            setFamilyMessage(`Saved. ${name} has been updated for everyone.`);
          }}
        />
      </Card>

      {/* Access */}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-extrabold text-ink">Family access</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                {manager
                  ? 'Invite people by verified email, change roles, pause or remove access, and transfer ownership.'
                  : 'Only the family owner and admins can invite people or change access. Ask them if someone needs to be added or removed.'}
              </p>
            </div>
          </div>
          {manager && (
            <Link
              to="/settings/access"
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-2xl bg-brand-gradient px-4 text-sm font-extrabold text-white shadow-[0_10px_24px_-12px_rgb(234_88_12/0.75)] transition-all hover:brightness-105"
            >
              <Users className="h-4 w-4" aria-hidden="true" />
              Manage access
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}
        </div>
      </Card>

      {/* Appearance */}
      <Card className="p-5 sm:p-6">
        <h2 className="text-lg font-extrabold text-ink">Appearance</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          Choose how My Family looks on this device. “System” follows your phone or computer’s setting.
        </p>
        <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-surface-3 p-1.5" role="group" aria-label="Theme">
          {THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
            const active = preference === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                onClick={() => setPreference(value)}
                className={`flex min-h-12 items-center justify-center gap-2 rounded-xl px-2 text-sm font-bold transition-all ${
                  active
                    ? 'bg-surface text-ink shadow-sm ring-1 ring-line'
                    : 'text-muted hover:text-ink'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
                {active && <Check className="hidden h-3.5 w-3.5 text-brand sm:block" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </Card>

      {/* Install app (PWA) */}
      <InstallAppCard />
    </div>
  );
}

function FamilySettingsForm({
  family,
  actorId,
  canEdit,
  onSaved,
}: {
  family: Family;
  actorId: string;
  canEdit: boolean;
  onSaved: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(family.name);
  const [currencyCode, setCurrencyCode] = useState(family.currencyCode);
  const [adultAgeThreshold, setAdultAgeThreshold] = useState(String(family.adultAgeThreshold));
  const [errors, setErrors] = useState<{ name?: string; currency?: string; threshold?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (!canEdit) return;

    const nextErrors: typeof errors = {};
    const nameResult = validateFamilyName(name);
    if (!nameResult.ok) nextErrors.name = nameResult.error;

    const currency = currencyCode.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) nextErrors.currency = 'Use a 3-letter currency code, such as INR or USD.';

    const threshold = Number(adultAgeThreshold);
    if (!Number.isInteger(threshold) || threshold < 1 || threshold > 120) {
      nextErrors.threshold = 'Enter a whole number between 1 and 120.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || !nameResult.ok) return;

    setSaving(true);
    try {
      // Firestore rules allow this update only for active owners/admins and
      // only for these five fields, with matching audit values.
      await updateDoc(doc(getFirebaseDb(), 'families', family.id), {
        name: nameResult.value,
        currencyCode: currency,
        adultAgeThreshold: threshold,
        updatedAt: serverTimestamp(),
        updatedBy: actorId,
      });
      await onSaved(nameResult.value);
    } catch (error) {
      const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
      if (code === 'permission-denied') {
        setFormError('Only family owners and admins can change these settings.');
      } else {
        console.error('[settings] family update failed', error);
        setFormError(
          getFirestoreErrorMessage(error, 'We could not save your family details. Please try again.'),
        );
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
      {formError && <Alert tone="error">{formError}</Alert>}

      <Field label="Family name" htmlFor="settings-family-name" error={errors.name}>
        <Input
          id="settings-family-name"
          value={name}
          maxLength={80}
          onChange={(event) => setName(event.target.value)}
          disabled={!canEdit || saving}
          aria-invalid={Boolean(errors.name)}
          aria-describedby={errors.name ? 'settings-family-name-error' : undefined}
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Currency"
          htmlFor="settings-currency"
          error={errors.currency}
          hint="3-letter code. New expenses default to this currency."
        >
          <Input
            id="settings-currency"
            value={currencyCode}
            maxLength={3}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setCurrencyCode(event.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
            disabled={!canEdit || saving}
            aria-invalid={Boolean(errors.currency)}
            aria-describedby={errors.currency ? 'settings-currency-error' : 'settings-currency-hint'}
          />
        </Field>

        <Field
          label="Adult age"
          htmlFor="settings-adult-age"
          error={errors.threshold}
          hint="Profiles younger than this count as children."
        >
          <Input
            id="settings-adult-age"
            type="number"
            inputMode="numeric"
            min={1}
            max={120}
            step={1}
            value={adultAgeThreshold}
            onChange={(event) => setAdultAgeThreshold(event.target.value)}
            disabled={!canEdit || saving}
            aria-invalid={Boolean(errors.threshold)}
            aria-describedby={errors.threshold ? 'settings-adult-age-error' : 'settings-adult-age-hint'}
          />
        </Field>
      </div>

      {canEdit && (
        <div className="flex justify-end pt-1">
          <Button type="submit" loading={saving}>
            {!saving && <Save className="h-4 w-4" aria-hidden="true" />}
            Save family details
          </Button>
        </div>
      )}
    </form>
  );
}
