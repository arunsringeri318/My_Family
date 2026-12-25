import { useEffect, useId, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import {
  CheckCircle2,
  Download,
  EllipsisVertical,
  FileDown,
  FileUp,
  Loader2,
  Monitor,
  Moon,
  Share,
  Smartphone,
  Sun,
  X,
} from 'lucide-react';
import { Alert, Button } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { useTheme, type ThemePreference } from '@/features/theme/theme-context';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import {
  backupFileName,
  backupRecordCount,
  parseFamilyBackup,
  summarizeBackup,
  type BackupSummary,
  type FamilyBackup,
} from '@/lib/backup';
import {
  BackupImportError,
  exportFamilyBackup,
  importFamilyBackup,
  type BackupImportProgress,
} from '@/lib/backup-import';
import { cn } from '@/lib/cn';
import { getFirestoreErrorMessage } from '@/lib/errors';
import { pluralize } from '@/lib/format';
import { isIosDevice } from '@/lib/pwa';
import { canManageAccess } from '@/types/domain';

const MAX_IMPORT_BYTES = 15 * 1024 * 1024;

const THEME_OPTIONS: Array<{ value: ThemePreference; label: string; icon: typeof Sun }> = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

type ImportState =
  | { stage: 'preview'; fileName: string; backup: FamilyBackup }
  | { stage: 'importing'; fileName: string; backup: FamilyBackup; progress: BackupImportProgress }
  | { stage: 'success'; summary: BackupSummary }
  | { stage: 'error'; title: string; message: string }
  | null;

function downloadJsonFile(fileName: string, json: string) {
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function AppDialog({
  title,
  onClose,
  busy = false,
  footer,
  children,
}: {
  title: string;
  onClose: () => void;
  busy?: boolean;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const titleId = useId();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [busy, onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
      <button
        type="button"
        aria-label="Close dialog"
        tabIndex={-1}
        className="absolute inset-0 cursor-default bg-stone-950/55 backdrop-blur-sm"
        onClick={() => !busy && onClose()}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-10 max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-line bg-surface p-5 shadow-2xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id={titleId} className="text-lg font-extrabold tracking-tight text-ink">
            {title}
          </h2>
          <button
            type="button"
            onClick={() => !busy && onClose()}
            disabled={busy}
            aria-label="Close"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-surface-3 hover:text-ink disabled:opacity-60"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="mt-3 text-sm leading-relaxed text-muted">{children}</div>
        {footer && <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{footer}</div>}
      </div>
    </div>
  );
}

function BackupCounts({ summary }: { summary: BackupSummary }) {
  const rows: Array<[string, string]> = [
    ['Profiles', pluralize(summary.members, 'profile')],
    ['Relationships', pluralize(summary.relationships, 'relationship')],
    ['Events', pluralize(summary.events, 'event')],
    ['Reminders', pluralize(summary.reminders, 'reminder')],
    ['Growth measurements', pluralize(summary.growthEntries, 'measurement')],
  ];
  return (
    <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-2xl border border-line bg-surface-2/60 px-3.5 py-3 text-xs">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between gap-2">
          <dt className="font-semibold text-muted">{label}</dt>
          <dd className="font-extrabold text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Header three-dot menu with Install app, Export data (owners/admins only) and
 * Import data. Exports download a JSON backup; imports validate the file and
 * add its records as new documents without deleting anything.
 */
export function AppMenu() {
  const { membership } = useAuth();
  const family = membership?.family;
  const manager = canManageAccess(membership?.role);
  const { canInstall, installed, install } = usePwaInstall();
  const { preference, setPreference } = useTheme();
  const ios = isIosDevice();

  const [menuOpen, setMenuOpen] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [installNotice, setInstallNotice] = useState<string | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);
  const [importState, setImportState] = useState<ImportState>(null);

  const menuRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  function openInstallDialog() {
    setMenuOpen(false);
    setInstallNotice(null);
    setInstallError(null);
    setInstallOpen(true);
  }

  async function handleInstall() {
    if (installing) return;
    setInstallNotice(null);
    setInstallError(null);
    setInstalling(true);
    try {
      const outcome = await install();
      if (outcome === 'dismissed') {
        setInstallNotice('No problem — you can install My Family any time from your browser menu.');
      } else if (outcome === 'unavailable') {
        setInstallError(
          'The install prompt is not available right now. Use your browser menu → Install app or Add to Home screen.',
        );
      }
    } catch (error) {
      console.error('[pwa] install prompt failed', error);
      setInstallError(
        'We could not open the install prompt. Use your browser menu → Install app or Add to Home screen.',
      );
    } finally {
      setInstalling(false);
    }
  }

  async function handleExport() {
    if (!family || !manager || exportBusy) return;
    setMenuOpen(false);
    setExportBusy(true);
    try {
      const backup = await exportFamilyBackup(family);
      downloadJsonFile(backupFileName(family.name), JSON.stringify(backup, null, 2));
    } catch (error) {
      console.error('[backup] export failed', error);
      setImportState({
        stage: 'error',
        title: 'Export failed',
        message: getFirestoreErrorMessage(
          error,
          'We could not export your family data right now. Check your connection and try again.',
        ),
      });
    } finally {
      setExportBusy(false);
    }
  }

  function handleOpenImport() {
    setMenuOpen(false);
    fileInputRef.current?.click();
  }

  async function handleImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!manager) {
      setImportState({
        stage: 'error',
        title: 'Import not allowed',
        message: 'Only family owners and admins can import family data.',
      });
      return;
    }
    if (file.size > MAX_IMPORT_BYTES) {
      setImportState({
        stage: 'error',
        title: 'Could not import this file',
        message: 'This backup file is too large. Choose a JSON file exported from My Family (15 MB or smaller).',
      });
      return;
    }

    let raw: unknown;
    try {
      raw = JSON.parse(await file.text());
    } catch {
      setImportState({
        stage: 'error',
        title: 'Could not import this file',
        message: 'This file is not valid JSON. Choose a backup file exported from My Family.',
      });
      return;
    }

    const parsed = parseFamilyBackup(raw);
    if (!parsed.ok) {
      setImportState({ stage: 'error', title: 'Could not import this file', message: parsed.error });
      return;
    }
    setImportState({ stage: 'preview', fileName: file.name, backup: parsed.value });
  }

  async function handleConfirmImport() {
    if (!family || !manager || !importState || importState.stage !== 'preview') return;
    const { backup, fileName } = importState;
    const total = backupRecordCount(summarizeBackup(backup));
    setImportState({
      stage: 'importing',
      fileName,
      backup,
      progress: { completed: 0, total },
    });
    try {
      const summary = await importFamilyBackup(family.id, backup, (progress) => {
        setImportState({ stage: 'importing', fileName, backup, progress });
      });
      setImportState({ stage: 'success', summary });
    } catch (error) {
      if (error instanceof BackupImportError) {
        const detail = getFirestoreErrorMessage(
          error.cause,
          'One of the records could not be saved. Check your connection and try again.',
        );
        setImportState({
          stage: 'error',
          title: 'Import stopped early',
          message: `${error.completed} of ${error.total} records were imported before the problem. ${detail} Existing records were kept; you can import the remaining data by fixing the issue and trying again.`,
        });
      } else {
        setImportState({
          stage: 'error',
          title: 'Import failed',
          message: getFirestoreErrorMessage(error, 'We could not import this backup. Please try again.'),
        });
      }
    }
  }

  const menuItemClass =
    'flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-bold text-ink-soft transition-colors hover:bg-surface-3 hover:text-ink disabled:cursor-not-allowed disabled:opacity-60';

  return (
    <>
      <div ref={menuRef} className="relative">
        <button
          type="button"
          aria-label="More options"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          title="More options"
          onClick={() => setMenuOpen((open) => !open)}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-muted transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <EllipsisVertical className="h-5 w-5" aria-hidden="true" />
        </button>

        {menuOpen && (
          <div
            role="menu"
            aria-label="App options"
            className="absolute top-full right-0 z-50 mt-2 w-60 rounded-2xl border border-line bg-surface p-1.5 shadow-2xl"
          >
            <button type="button" role="menuitem" className={menuItemClass} onClick={openInstallDialog}>
              {installed ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
              ) : (
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span className="flex-1">Install app</span>
              {installed && <span className="text-[0.66rem] font-semibold text-muted">Installed</span>}
            </button>

            <div className="my-1 border-t border-line" role="separator" />
            <p className="px-3 pt-1 pb-1.5 text-[0.62rem] font-extrabold tracking-[0.14em] text-muted uppercase">
              Appearance
            </p>
            <div role="group" aria-label="Appearance" className="grid grid-cols-3 gap-1 px-1 pb-1">
              {THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
                const active = preference === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    onClick={() => {
                      setPreference(value);
                      setMenuOpen(false);
                    }}
                    className={cn(
                      'flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[0.68rem] font-bold transition-colors',
                      active
                        ? 'bg-brand-soft text-brand-strong ring-1 ring-brand/20'
                        : 'text-muted hover:bg-surface-3 hover:text-ink',
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {label}
                  </button>
                );
              })}
            </div>

            {manager && (
              <>
                <div className="my-1 border-t border-line" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className={menuItemClass}
                  onClick={() => void handleExport()}
                  disabled={exportBusy}
                >
                  {exportBusy ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                  ) : (
                    <FileDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span className="flex-1">{exportBusy ? 'Preparing export…' : 'Export data'}</span>
                  <span className="text-[0.62rem] font-extrabold tracking-wide text-muted uppercase">Admin</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={menuItemClass}
                  onClick={handleOpenImport}
                  disabled={exportBusy}
                >
                  <FileUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="flex-1">Import data</span>
                  <span className="text-[0.62rem] font-extrabold tracking-wide text-muted uppercase">Admin</span>
                </button>
              </>
            )}
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
          onChange={(event) => void handleImportFile(event)}
        />
      </div>

      {installOpen && (
        <AppDialog
          title="Install app"
          onClose={() => !installing && setInstallOpen(false)}
          busy={installing}
          footer={
            <Button variant="secondary" onClick={() => setInstallOpen(false)} disabled={installing}>
              Close
            </Button>
          }
        >
          <p>
            Add My Family to your phone, tablet or computer. It opens in its own window like an app and can show the
            app shell even when you are offline.
          </p>

          <div className="mt-4 space-y-3">
            {!installed && installError && <Alert tone="error">{installError}</Alert>}
            {!installed && installNotice && <Alert tone="info">{installNotice}</Alert>}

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
                  On iPhone and iPad, open this page in Safari, tap the{' '}
                  <span className="font-bold text-ink">Share</span> button, then choose{' '}
                  <span className="font-bold text-ink">Add to Home Screen</span>.
                </p>
              </div>
            ) : (
              <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface-2/60 px-4 py-3.5">
                <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                <p className="text-sm leading-relaxed text-muted">
                  Open your browser menu and choose <span className="font-bold text-ink">Install app</span> (Chrome or
                  Edge) or <span className="font-bold text-ink">Add to Home Screen</span> (Safari). If you do not see it
                  yet, refresh the page or sign in once and try again.
                </p>
              </div>
            )}
          </div>
        </AppDialog>
      )}

      {importState?.stage === 'preview' && (() => {
        const summary = summarizeBackup(importState.backup);
        const count = backupRecordCount(summary);
        return (
          <AppDialog
            title="Import family data?"
            onClose={() => setImportState(null)}
            footer={
              <>
                <Button variant="secondary" onClick={() => setImportState(null)}>
                  Cancel
                </Button>
                <Button onClick={() => void handleConfirmImport()}>
                  <FileUp className="h-4 w-4" aria-hidden="true" />
                  {count === 0 ? 'Import empty backup' : `Import ${pluralize(count, 'record')}`}
                </Button>
              </>
            }
          >
            <p>
              File: <span className="font-bold break-all text-ink">{importState.fileName}</span>
            </p>
            <BackupCounts summary={summary} />
            <Alert tone="info" className="mt-4">
              Records in this backup are added as new items in {family?.name ?? 'your family'}. Existing records are
              kept, and family settings are not changed.
            </Alert>
          </AppDialog>
        );
      })()}

      {importState?.stage === 'importing' && (
        <AppDialog title="Importing family data…" onClose={() => undefined} busy>
          <p>
            Importing {importState.progress.completed} of {importState.progress.total} records from{' '}
            <span className="font-bold break-all text-ink">{importState.fileName}</span>. Please keep this tab open.
          </p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-3">
            <div
              className="h-full rounded-full bg-brand transition-all"
              style={{
                width: `${
                  importState.progress.total === 0
                    ? 100
                    : Math.round((importState.progress.completed / importState.progress.total) * 100)
                }%`,
              }}
            />
          </div>
        </AppDialog>
      )}

      {importState?.stage === 'success' && (
        <AppDialog
          title="Import complete"
          onClose={() => setImportState(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setImportState(null)}>
                Close
              </Button>
              {backupRecordCount(importState.summary) > 0 && (
                <Button onClick={() => window.location.reload()}>Reload app</Button>
              )}
            </>
          }
        >
          {backupRecordCount(importState.summary) === 0 ? (
            <Alert tone="info">This backup did not contain any records to import.</Alert>
          ) : (
            <>
              <Alert tone="success">
                Your backup was added to {family?.name ?? 'your family'}. Reload the app to see the imported records on
                every page.
              </Alert>
              <BackupCounts summary={importState.summary} />
            </>
          )}
        </AppDialog>
      )}

      {importState?.stage === 'error' && (
        <AppDialog
          title={importState.title}
          onClose={() => setImportState(null)}
          footer={<Button onClick={() => setImportState(null)}>OK</Button>}
        >
          <Alert tone="error">{importState.message}</Alert>
        </AppDialog>
      )}
    </>
  );
}
