import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Baby,
  BellRing,
  CalendarClock,
  Check,
  Circle,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Spinner,
  Textarea,
} from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { GrowthTracker } from '@/features/growth/GrowthTracker';
import {
  createFamilyReminder,
  deleteFamilyReminder,
  loadFamilyReminders,
  setFamilyReminderDone,
  updateFamilyReminder,
} from '@/lib/family-data';
import { getFirestoreErrorMessage } from '@/lib/errors';
import { formatIsoDate, pluralize } from '@/lib/format';
import { formatReminderTime, reminderState, sortReminders, type ReminderState } from '@/lib/reminders';
import { canManageAccess, type FamilyReminder } from '@/types/domain';

interface ReminderFormState {
  title: string;
  date: string;
  time: string;
  notes: string;
}

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function emptyForm(): ReminderFormState {
  return { title: '', date: todayIso(), time: '', notes: '' };
}

const STATE_BADGE: Record<Exclude<ReminderState, 'done'>, { label: string; tone: 'danger' | 'brand' | 'neutral' }> = {
  overdue: { label: 'Overdue', tone: 'danger' },
  today: { label: 'Today', tone: 'brand' },
  upcoming: { label: 'Upcoming', tone: 'neutral' },
};

export function RemindersPage() {
  const { user, membership } = useAuth();
  const family = membership?.family;
  const manager = canManageAccess(membership?.role);

  const [view, setView] = useState<'reminders' | 'growth'>('reminders');
  const [reminders, setReminders] = useState<FamilyReminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ReminderFormState>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FamilyReminder | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(
    async (showSpinner: boolean) => {
      if (!family) return;
      if (showSpinner) setLoading(true);
      setLoadError(null);
      try {
        setReminders(await loadFamilyReminders(family.id));
      } catch (error) {
        console.error('[reminders] load failed', error);
        setLoadError(getFirestoreErrorMessage(error, 'We could not load family reminders right now. Please try again.'));
      } finally {
        if (showSpinner) setLoading(false);
      }
    },
    [family],
  );

  useEffect(() => {
    // Fetching reminders from Firestore when the family changes or the user refreshes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadData(true);
  }, [family, reloadToken, loadData]);

  if (!user || !membership || !family) return null;

  const sorted = sortReminders(reminders);
  const openCount = sorted.filter((reminder) => !reminder.done).length;
  const doneCount = sorted.length - openCount;
  const canDelete = (reminder: FamilyReminder) => manager || reminder.createdBy === user.uid;

  function openAddForm() {
    setEditingId(null);
    setForm(emptyForm());
    setFormError(null);
    setMessage(null);
    setActionError(null);
    setFormOpen(true);
  }

  function openEditForm(reminder: FamilyReminder) {
    setEditingId(reminder.id);
    setForm({ title: reminder.title, date: reminder.date, time: reminder.time ?? '', notes: reminder.notes ?? '' });
    setFormError(null);
    setMessage(null);
    setActionError(null);
    setFormOpen(true);
  }

  function closeForm() {
    if (saving) return;
    setFormOpen(false);
    setEditingId(null);
    setFormError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setFormError(null);
    setSaving(true);
    try {
      if (editingId) {
        await updateFamilyReminder(family!.id, editingId, form);
        setMessage('Reminder updated.');
      } else {
        await createFamilyReminder(family!.id, form);
        setMessage('Reminder added.');
      }
      setFormOpen(false);
      setEditingId(null);
      setForm(emptyForm());
      await loadData(false);
    } catch (error) {
      setFormError(getFirestoreErrorMessage(error, 'We could not save this reminder. Please try again.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleDone(reminder: FamilyReminder) {
    if (busyId) return;
    setBusyId(reminder.id);
    setActionError(null);
    setMessage(null);
    try {
      await setFamilyReminderDone(family!.id, reminder.id, !reminder.done);
      await loadData(false);
    } catch (error) {
      setActionError(getFirestoreErrorMessage(error, 'We could not update this reminder. Please try again.'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setActionError(null);
    try {
      await deleteFamilyReminder(family!.id, deleteTarget.id);
      setDeleteTarget(null);
      setMessage('Reminder deleted.');
      await loadData(false);
    } catch (error) {
      setActionError(getFirestoreErrorMessage(error, 'We could not delete this reminder. Please try again.'));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Things to remember"
        title="Reminders"
        description={`Bills, check-ups, calls and family to-dos for ${family.name}. Open reminders rise to the top, and the growth tracker keeps infant weight, height and custom measurements in one place.`}
        actions={
          view === 'reminders' ? (
            <Button onClick={openAddForm} disabled={formOpen}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add reminder
            </Button>
          ) : undefined
        }
      />

      <div
        role="tablist"
        aria-label="Reminders and infant growth tracker"
        className="inline-flex w-full max-w-md rounded-2xl bg-surface-3 p-1"
      >
        <button
          id="reminders-tab"
          type="button"
          role="tab"
          aria-selected={view === 'reminders'}
          aria-controls="reminders-panel"
          onClick={() => setView('reminders')}
          className={`inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-xl px-3 text-sm font-bold transition-all ${
            view === 'reminders' ? 'bg-surface text-ink shadow-sm ring-1 ring-line' : 'text-muted hover:text-ink'
          }`}
        >
          <BellRing className="h-4 w-4" aria-hidden="true" />
          Reminders
        </button>
        <button
          id="growth-tab"
          type="button"
          role="tab"
          aria-selected={view === 'growth'}
          aria-controls="growth-panel"
          onClick={() => setView('growth')}
          className={`inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-xl px-3 text-sm font-bold transition-all ${
            view === 'growth' ? 'bg-surface text-ink shadow-sm ring-1 ring-line' : 'text-muted hover:text-ink'
          }`}
        >
          <Baby className="h-4 w-4" aria-hidden="true" />
          Growth tracker
        </button>
      </div>

      {view === 'growth' ? (
        <div id="growth-panel" role="tabpanel" aria-labelledby="growth-tab">
          <GrowthTracker />
        </div>
      ) : (
        <div id="reminders-panel" role="tabpanel" aria-labelledby="reminders-tab" className="space-y-6">
      {message && <Alert tone="success">{message}</Alert>}
      {actionError && <Alert tone="error">{actionError}</Alert>}

      {formOpen && (
        <Card className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-ink">{editingId ? 'Edit reminder' : 'Add a reminder'}</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                Reminders are private to your family and appear in this list for every active member.
              </p>
            </div>
            <button
              type="button"
              onClick={closeForm}
              disabled={saving}
              aria-label="Close form"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-surface-3 hover:text-ink disabled:opacity-60"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {formError && (
            <Alert tone="error" className="mt-4">
              {formError}
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
            <Field label="Title" htmlFor="reminder-title">
              <Input
                id="reminder-title"
                value={form.title}
                onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
                maxLength={80}
                autoComplete="off"
                placeholder="e.g. Grandpa’s doctor appointment"
                required
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Date" htmlFor="reminder-date">
                <Input
                  id="reminder-date"
                  type="date"
                  value={form.date}
                  onChange={(event) => setForm((current) => ({ ...current, date: event.target.value }))}
                  required
                />
              </Field>
              <Field label="Time" htmlFor="reminder-time" optional hint="Leave blank for an all-day reminder.">
                <Input
                  id="reminder-time"
                  type="time"
                  value={form.time}
                  onChange={(event) => setForm((current) => ({ ...current, time: event.target.value }))}
                />
              </Field>
            </div>

            <Field label="Notes" htmlFor="reminder-notes" optional>
              <Textarea
                id="reminder-notes"
                value={form.notes}
                onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
                maxLength={500}
                placeholder="Optional details"
              />
            </Field>

            <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={closeForm} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                <Save className="h-4 w-4" aria-hidden="true" />
                {editingId ? 'Save changes' : 'Add reminder'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {loadError && (
        <Alert
          tone="error"
          action={
            <Button variant="secondary" size="sm" onClick={() => setReloadToken((value) => value + 1)} loading={loading}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Try again
            </Button>
          }
        >
          {loadError}
        </Alert>
      )}

      {loading && reminders.length === 0 ? (
        <Card className="flex items-center justify-center gap-3 p-10 text-sm font-semibold text-muted">
          <Spinner />
          Loading family reminders…
        </Card>
      ) : reminders.length === 0 ? (
        <Card>
          <EmptyState
            icon={BellRing}
            title="No reminders yet"
            description="Add a reminder for anything the family should not forget — a payment, a check-up, a birthday call or a form to submit. Nothing is pre-filled."
            action={
              <Button onClick={openAddForm}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add the first reminder
              </Button>
            }
          />
        </Card>
      ) : (
        <Card className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-ink">All reminders</h2>
              <p className="text-xs text-muted">
                {pluralize(openCount, 'open reminder')}
                {doneCount > 0 ? ` · ${pluralize(doneCount, 'completed')}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setReloadToken((value) => value + 1)}
              disabled={loading}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl px-2 text-xs font-bold text-muted hover:text-ink disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh
            </button>
          </div>

          <ul className="mt-3 divide-y divide-line">
            {sorted.map((reminder) => {
              const state = reminderState(reminder);
              const timeLabel = formatReminderTime(reminder.time);
              return (
                <li key={reminder.id} className="flex items-start gap-3.5 py-4">
                  <button
                    type="button"
                    onClick={() => void handleToggleDone(reminder)}
                    disabled={busyId === reminder.id}
                    aria-label={reminder.done ? `Restore ${reminder.title}` : `Mark ${reminder.title} as done`}
                    title={reminder.done ? 'Mark as not done' : 'Mark as done'}
                    className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-colors disabled:opacity-60 ${
                      reminder.done
                        ? 'border-success bg-success-soft text-success'
                        : 'border-line-strong bg-surface text-muted hover:border-brand hover:text-brand'
                    }`}
                  >
                    {reminder.done ? (
                      <Check className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Circle className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p
                        className={`break-words text-sm font-extrabold ${
                          reminder.done ? 'text-muted line-through' : 'text-ink'
                        }`}
                      >
                        {reminder.title}
                      </p>
                      {state !== 'done' ? (
                        <Badge tone={STATE_BADGE[state].tone}>{STATE_BADGE[state].label}</Badge>
                      ) : (
                        <Badge tone="success">Done</Badge>
                      )}
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
                      <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {formatIsoDate(reminder.date, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}
                        {timeLabel ? ` at ${timeLabel}` : ' · All day'}
                      </span>
                    </p>
                    {reminder.notes && (
                      <p className="mt-1.5 break-words whitespace-pre-line text-xs leading-relaxed text-ink-soft">
                        {reminder.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditForm(reminder)}
                      aria-label={`Edit ${reminder.title}`}
                      title="Edit reminder"
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-muted transition-colors hover:bg-surface-3 hover:text-ink"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                    {canDelete(reminder) && (
                      <button
                        type="button"
                        onClick={() => {
                          setActionError(null);
                          setDeleteTarget(reminder);
                        }}
                        aria-label={`Delete ${reminder.title}`}
                        title="Delete reminder"
                        className="flex h-9 w-9 items-center justify-center rounded-xl text-muted transition-colors hover:bg-danger-soft hover:text-danger"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          <p className="mt-3 flex items-start gap-2 rounded-2xl border border-line bg-surface-2/60 px-3.5 py-3 text-xs leading-relaxed text-muted">
            <RotateCcw className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Reminders are shown inside the app. A completed reminder can be restored at any time by tapping its check
            mark again.
          </p>
        </Card>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.title ?? 'this reminder'}?`}
        description="This reminder will be removed for everyone in the family. This cannot be undone."
        confirmLabel="Delete reminder"
        busy={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />
        </div>
      )}
    </div>
  );
}
