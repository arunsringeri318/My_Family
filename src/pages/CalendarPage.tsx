import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Pencil, Plus, RefreshCw, Save, Trash2, X } from 'lucide-react';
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
  Select,
  Spinner,
  Textarea,
} from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { buildUpcoming, pastCustomEvents, type UpcomingItem } from '@/lib/calendar';
import {
  createFamilyEvent,
  deleteFamilyEvent,
  loadFamilyEvents,
  loadFamilyMembers,
  updateFamilyEvent,
} from '@/lib/family-data';
import { getFirestoreErrorMessage } from '@/lib/errors';
import { formatIsoDate, pluralize } from '@/lib/format';
import {
  canManageAccess,
  type FamilyEvent,
  type FamilyEventType,
  type FamilyMember,
} from '@/types/domain';

interface EventFormState {
  title: string;
  date: string;
  type: FamilyEventType;
  notes: string;
}

const EMPTY_FORM: EventFormState = {
  title: '',
  date: '',
  type: 'anniversary',
  notes: '',
};

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function typeLabel(type: FamilyEventType): string {
  return type === 'anniversary' ? 'Anniversary' : 'Custom event';
}

export function CalendarPage() {
  const { user, membership } = useAuth();
  const family = membership?.family;
  const manager = canManageAccess(membership?.role);

  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [events, setEvents] = useState<FamilyEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<EventFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FamilyEvent | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(
    async (showSpinner: boolean) => {
      if (!family) return;
      if (showSpinner) setLoading(true);
      setLoadError(null);
      try {
        const [loadedMembers, loadedEvents] = await Promise.all([
          loadFamilyMembers(family.id),
          loadFamilyEvents(family.id),
        ]);
        setMembers(loadedMembers);
        setEvents(loadedEvents);
      } catch (error) {
        console.error('[calendar] load failed', error);
        setLoadError(getFirestoreErrorMessage(error, 'We could not load the calendar right now. Please try again.'));
      } finally {
        if (showSpinner) setLoading(false);
      }
    },
    [family],
  );

  useEffect(() => {
    // Fetching profiles and events from Firestore when the family changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadData(true);
  }, [family, reloadToken, loadData]);

  if (!user || !membership || !family) return null;

  const today = todayIso();
  const upcoming = buildUpcoming(members, events);
  const past = pastCustomEvents(events);
  const eventById = new Map(events.map((event) => [event.id, event]));

  const canDeleteEvent = (event: FamilyEvent) => manager || event.createdBy === user.uid;

  function openAddForm() {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, date: today });
    setFormError(null);
    setMessage(null);
    setActionError(null);
    setFormOpen(true);
  }

  function openEditForm(event: FamilyEvent) {
    setEditingId(event.id);
    setForm({ title: event.title, date: event.date, type: event.type, notes: event.notes ?? '' });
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
        await updateFamilyEvent(family!.id, editingId, form);
        setMessage('Event updated.');
      } else {
        await createFamilyEvent(family!.id, form);
        setMessage('Event added to the calendar.');
      }
      setFormOpen(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
      await loadData(false);
    } catch (error) {
      setFormError(getFirestoreErrorMessage(error, 'We could not save this event. Please try again.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setActionError(null);
    try {
      await deleteFamilyEvent(family!.id, deleteTarget.id);
      setDeleteTarget(null);
      setMessage('Event removed.');
      await loadData(false);
    } catch (error) {
      setActionError(getFirestoreErrorMessage(error, 'We could not delete this event. Please try again.'));
    } finally {
      setDeleting(false);
    }
  }

  function renderUpcomingItem(item: UpcomingItem) {
    const event = item.eventId ? eventById.get(item.eventId) : undefined;
    const badgeTone = item.kind === 'birthday' ? 'brand' : item.kind === 'anniversary' ? 'accent' : 'neutral';
    const isToday = item.nextDate === today;
    return (
      <li key={item.key} className="flex items-start gap-3.5 py-3.5">
        <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-2xl bg-surface-2 text-center">
          <span className="text-[0.62rem] font-extrabold tracking-wide text-muted uppercase">
            {formatIsoDate(item.nextDate, { month: 'short' })}
          </span>
          <span className="text-base leading-tight font-extrabold text-ink">
            {formatIsoDate(item.nextDate, { day: 'numeric' })}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="break-words text-sm font-extrabold text-ink">{item.title}</p>
            <Badge tone={badgeTone}>{item.subtitle}</Badge>
            {isToday && <Badge tone="success">Today</Badge>}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            {item.kind === 'birthday'
              ? item.years !== null && item.years > 0
                ? `Turns ${item.years} on ${formatIsoDate(item.nextDate, { day: 'numeric', month: 'long', year: 'numeric' })}`
                : formatIsoDate(item.nextDate, { day: 'numeric', month: 'long', year: 'numeric' })
              : item.kind === 'anniversary'
                ? item.years !== null && item.years > 0
                  ? `${pluralize(item.years, 'year')} on ${formatIsoDate(item.nextDate, { day: 'numeric', month: 'long', year: 'numeric' })}`
                  : formatIsoDate(item.nextDate, { day: 'numeric', month: 'long', year: 'numeric' })
                : formatIsoDate(item.nextDate, { day: 'numeric', month: 'long', year: 'numeric' })}
            {event?.notes ? ` · ${event.notes}` : ''}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {item.kind === 'birthday' || (item.kind === 'anniversary' && item.memberId) ? (
              <Link
                to="/family"
                className="inline-flex min-h-8 items-center rounded-lg text-xs font-bold text-brand-strong underline-offset-4 hover:underline"
              >
                {item.kind === 'birthday' ? 'Manage birthday in Family' : 'Manage anniversary in Family'}
              </Link>
            ) : (
              event && (
                <>
                  <button
                    type="button"
                    onClick={() => openEditForm(event)}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg px-1.5 text-xs font-bold text-muted hover:text-ink"
                    aria-label={`Edit ${event.title}`}
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    Edit
                  </button>
                  {canDeleteEvent(event) && (
                    <button
                      type="button"
                      onClick={() => {
                        setActionError(null);
                        setDeleteTarget(event);
                      }}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg px-1.5 text-xs font-bold text-muted hover:text-danger"
                      aria-label={`Delete ${event.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Delete
                    </button>
                  )}
                </>
              )
            )}
          </div>
        </div>
      </li>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Dates that matter"
        title="Calendar"
        description="Birthdays from family profiles, yearly anniversaries and custom family events gathered in one gentle list."
        actions={
          <Button onClick={openAddForm} disabled={formOpen}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add event
          </Button>
        }
      />

      {message && <Alert tone="success">{message}</Alert>}
      {actionError && <Alert tone="error">{actionError}</Alert>}

      {formOpen && (
        <Card className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-ink">{editingId ? 'Edit event' : 'Add a calendar event'}</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                Anniversaries repeat every year on the same date. Custom events happen once.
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
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Title" htmlFor="event-title">
                <Input
                  id="event-title"
                  value={form.title}
                  onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
                  maxLength={80}
                  autoComplete="off"
                  placeholder="e.g. Wedding anniversary"
                  required
                />
              </Field>
              <Field label="Event type" htmlFor="event-type">
                <Select
                  id="event-type"
                  value={form.type}
                  onChange={(event) => setForm((current) => ({ ...current, type: event.target.value as FamilyEventType }))}
                >
                  <option value="anniversary">Anniversary — repeats yearly</option>
                  <option value="custom">Custom event — one time</option>
                </Select>
              </Field>
            </div>
            <Field
              label={form.type === 'anniversary' ? 'Anniversary date' : 'Event date'}
              htmlFor="event-date"
              hint={form.type === 'anniversary' ? 'Use the original date (the year is used to count anniversaries).' : undefined}
            >
              <Input
                id="event-date"
                type="date"
                value={form.date}
                onChange={(event) => setForm((current) => ({ ...current, date: event.target.value }))}
                required
              />
            </Field>
            <Field label="Notes" htmlFor="event-notes" optional>
              <Textarea
                id="event-notes"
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
                {editingId ? 'Save changes' : 'Add event'}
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

      {loading && members.length === 0 && events.length === 0 ? (
        <Card className="flex items-center justify-center gap-3 p-10 text-sm font-semibold text-muted">
          <Spinner />
          Loading the family calendar…
        </Card>
      ) : (
        <>
          <Card className="p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-ink">Coming up</h2>
                <p className="text-xs text-muted">Sorted by the next date, starting today.</p>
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

            {upcoming.length === 0 ? (
              <div className="mt-2">
                <EmptyState
                  icon={CalendarDays}
                  title="No upcoming dates yet"
                  description="Add birthdays to family profiles or create an anniversary or custom event. Nothing is pre-filled."
                  action={
                    <div className="flex flex-wrap justify-center gap-2">
                      <Link
                        to="/family"
                        className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-line-strong bg-surface px-4 text-sm font-bold text-ink hover:bg-surface-2"
                      >
                        Add a profile
                      </Link>
                      <Button onClick={openAddForm}>
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        Add event
                      </Button>
                    </div>
                  }
                />
              </div>
            ) : (
              <ul className="mt-3 divide-y divide-line">{upcoming.map(renderUpcomingItem)}</ul>
            )}
          </Card>

          {past.length > 0 && (
            <Card className="p-5 sm:p-6">
              <h2 className="text-lg font-extrabold text-ink">Past events</h2>
              <p className="mt-1 text-xs text-muted">One-time events whose date has already passed.</p>
              <ul className="mt-3 divide-y divide-line">
                {past.map((event) => (
                  <li key={event.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-bold text-ink">{event.title}</p>
                      <p className="mt-0.5 text-xs text-muted">
                        {formatIsoDate(event.date)} · {typeLabel(event.type)}
                        {event.notes ? ` · ${event.notes}` : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditForm(event)}
                        aria-label={`Edit ${event.title}`}
                        title="Edit event"
                        className="flex h-9 w-9 items-center justify-center rounded-xl text-muted hover:bg-surface-3 hover:text-ink"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      {canDeleteEvent(event) && (
                        <button
                          type="button"
                          onClick={() => {
                            setActionError(null);
                            setDeleteTarget(event);
                          }}
                          aria-label={`Delete ${event.title}`}
                          title="Delete event"
                          className="flex h-9 w-9 items-center justify-center rounded-xl text-muted hover:bg-danger-soft hover:text-danger"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.title ?? 'this event'}?`}
        description="This event will be removed from the family calendar for everyone. This cannot be undone."
        confirmLabel="Delete event"
        busy={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />
    </div>
  );
}
