import { useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone } from 'lucide-react';
import { Alert, Button, Card } from '@/components/ui';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { isIosDevice } from '@/lib/pwa';

/**
 * "Install app" settings card. On supported browsers it opens the native
 * install prompt; on iOS Safari and other browsers it shows the manual steps.
 */
export function InstallAppCard() {
  const { canInstall, installed, install } = usePwaInstall();
  const [installing, setInstalling] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ios = isIosDevice();

  async function handleInstall() {
    if (installing) return;
    setNotice(null);
    setError(null);
    setInstalling(true);
    try {
      const outcome = await install();
      if (outcome === 'dismissed') {
        setNotice('No problem — you can install My Family any time from your browser menu.');
      } else if (outcome === 'unavailable') {
        setError('The install prompt is not available right now. Use your browser menu → Install app or Add to Home screen.');
      }
    } catch (caught) {
      console.error('[pwa] install prompt failed', caught);
      setError('We could not open the install prompt. Use your browser menu → Install app or Add to Home screen.');
    } finally {
      setInstalling(false);
    }
  }

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex items-start gap-3.5">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand-strong">
          <Download className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="text-lg font-extrabold text-ink">Install app</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            Add My Family to your phone, tablet or computer. It opens in its own window like an app and can show the
            app shell even when you are offline.
          </p>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        {!installed && error && <Alert tone="error">{error}</Alert>}
        {!installed && notice && <Alert tone="info">{notice}</Alert>}

        {installed ? (
          <div className="flex items-start gap-3 rounded-2xl border border-line bg-success-soft/60 px-4 py-3.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
            <p className="text-sm leading-relaxed text-ink">
              My Family is installed on this device. Open it from your home screen, app list or applications folder.
            </p>
          </div>
        ) : canInstall ? (
          <div>
            <Button onClick={() => void handleInstall()} loading={installing} disabled={installing}>
              {!installing && <Download className="h-4 w-4" aria-hidden="true" />}
              Install My Family
            </Button>
          </div>
        ) : ios ? (
          <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface-2/60 px-4 py-3.5">
            <Share className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
            <p className="text-sm leading-relaxed text-muted">
              On iPhone and iPad, open this page in Safari, tap the <span className="font-bold text-ink">Share</span>{' '}
              button, then choose <span className="font-bold text-ink">Add to Home Screen</span>.
            </p>
          </div>
        ) : (
          <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface-2/60 px-4 py-3.5">
            <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
            <p className="text-sm leading-relaxed text-muted">
              Open your browser menu and choose <span className="font-bold text-ink">Install app</span> (Chrome or Edge)
              or <span className="font-bold text-ink">Add to Home Screen</span> (Safari). If you do not see it yet,
              refresh the page or sign in once and try again.
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}
