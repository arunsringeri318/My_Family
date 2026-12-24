import { useState } from 'react';
import { sendEmailVerification } from 'firebase/auth';
import { MailCheck, RefreshCw, Send } from 'lucide-react';
import { Alert, Button } from '@/components/ui';
import { actionCodeSettings } from '@/lib/api';
import { getAuthErrorMessage } from '@/lib/errors';
import { useAuth } from './auth-context';

/**
 * Shown to signed-in users whose email address is not verified yet. Firestore
 * and Cloud Functions treat unverified accounts as untrusted, so this panel
 * offers a real resend action and a way to re-check after opening the link.
 */
export function EmailVerificationNotice({ next = '/' }: { next?: string }) {
  const { user, refreshUser } = useAuth();
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notYet, setNotYet] = useState(false);

  if (!user || user.emailVerified) return null;

  async function handleResend() {
    if (!user) return;
    setError(null);
    setSent(false);
    setSending(true);
    try {
      await sendEmailVerification(user, actionCodeSettings(next));
      setSent(true);
    } catch (caught) {
      setError(getAuthErrorMessage(caught, 'We could not send the verification email. Please try again.'));
    } finally {
      setSending(false);
    }
  }

  async function handleCheck() {
    setError(null);
    setNotYet(false);
    setChecking(true);
    try {
      const refreshed = await refreshUser();
      if (!refreshed?.emailVerified) {
        setNotYet(true);
      }
    } catch (caught) {
      setError(getAuthErrorMessage(caught, 'We could not check your verification yet. Please try again.'));
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="space-y-3">
      <Alert tone="info" title="Verify your email address">
        We sent a verification link to <strong className="font-bold">{user.email}</strong>. Open it in this browser,
        then come back here. Until then, creating a family or accepting an invitation stays locked.
      </Alert>
      {sent && <Alert tone="success">A fresh verification email is on its way.</Alert>}
      {notYet && (
        <Alert tone="warning">
          Not verified yet. Open the link in the email, then choose “I’ve verified my email” again.
        </Alert>
      )}
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button variant="secondary" className="flex-1" onClick={handleResend} loading={sending} disabled={checking}>
          {!sending && <Send className="h-4 w-4" aria-hidden="true" />}
          {sent ? 'Resend again' : 'Resend verification email'}
        </Button>
        <Button className="flex-1" onClick={handleCheck} loading={checking} disabled={sending}>
          {!checking && <RefreshCw className="h-4 w-4" aria-hidden="true" />}
          I’ve verified my email
        </Button>
      </div>
      <p className="flex items-start gap-1.5 text-xs leading-relaxed text-muted">
        <MailCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Check your spam folder if the email does not arrive within a few minutes.
      </p>
    </div>
  );
}
