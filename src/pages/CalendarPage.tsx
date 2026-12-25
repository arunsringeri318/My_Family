import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  RefreshCw,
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
import { Select, type SelectOption } from '@/components/Select';
import { useAuth } from '@/features/auth/auth-context';
import {
  buildMonthCalendar,
  buildUpcoming,
  pastCustomEvents,
  type CalendarDayCell,
  type UpcomingItem,
  type UpcomingKind,
} from '@/lib/calendar';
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

const EVENT_TYPE_OPTIONS: SelectOption[] = [
  { value: 'anniversary', label: 'Anniversary — repeats yearly' },
  { value: 'custom', label: 'Custom event — one time' },
];

const EMPTY_FORM: EventFormState = {
  title: '',
  date: '',
  type: 'anniversary',
  notes: '',
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const KIND_CHIP: Record<UpcomingKind, string> = {
  birthday: 'bg-brand-soft text-brand-strong',
  anniversary: 'bg-accent-soft text-accent',
  custom: 'bg-surface-3 text-ink-soft',
};

const KIND_DOT: Record<UpcomingKind, string> = {
  birthday: 'bg-brand',
  anniversary: 'bg-accent',
  custom: 'bg-muted',
};

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function monthStart(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function monthIso(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`;
}

function dateParts(iso: string): [number, number, number] | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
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
  const [viewDate, setViewDate] = useState(() => monthStart(new Date()));
  const [selectedDate, setSelectedDate] = useState<string | null>(() => todayIso());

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
        // Load profiles and events independently so a problem with one list
        // still leaves the other (for example birthdays) usable.
        const [membersResult, eventsResult] = await Promise.allSettled([
          loadFamilyMembers(family.id),
          loadFamilyEvents(family.id),
        ]);
        const failures: unknown[] = [];
        if (membersResult.status === 'fulfilled') {
          setMembers(membersResult.value);
        } else {
          failures.push(membersResult.reason);
        }
        if (eventsResult.status === 'fulfilled') {
          setEvents(eventsResult.value);
        } else {
          failures.push(eventsResult.reason);
        }
        if (failures.length > 0) {
          failures.forEach((error) => console.error('[calendar] load failed', error));
          setLoadError(
            getFirestoreErrorMessage(failures[0], 'We could not load the calendar right now. Please try again.'),
          );
        }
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
  const calendar = buildMonthCalendar(members, events, viewDate.getFullYear(), viewDate.getMonth());
  const weekCount = calendar.days.length / 7;
  const selectedDay =
    selectedDate === null
      ? null
      : calendar.days.find((day) => day.date === selectedDate && day.inMonth) ?? null;

  const canDeleteEvent = (event: FamilyEvent) => manager || event.createdBy === user.uid;

  function focusDate(iso: string) {
    const parts = dateParts(iso);
    if (!parts) return;
    setViewDate(new Date(parts[0], parts[1] - 1, 1));
    setSelectedDate(iso);
  }

  function moveMonth(delta: number) {
    const next = new Date(viewDate.getFullYear(), viewDate.getMonth() + delta, 1);
    setViewDate(next);
    const now = new Date();
    setSelectedDate(next.getFullYear() === now.getFullYear() && next.getMonth() === now.getMonth() ? today : null);
  }

  function goToToday() {
    setViewDate(monthStart(new Date()));
    setSelectedDate(today);
  }

  function selectDay(cell: CalendarDayCell) {
    setSelectedDate(cell.date);
    if (!cell.inMonth) {
      const parts = dateParts(cell.date);
      if (parts) setViewDate(new Date(parts[0], parts[1] - 1, 1));
    }
  }

  function openAddForm(date: string = today) {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, date });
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
      const savedDate = form.date;
      setFormOpen(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
      focusDate(savedDate);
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
      <li key={item.key} className="flex items-start gap-2.5 py-2.5">
        <div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl bg-surface-2 text-center">
          <span className="text-[0.6rem] leading-none font-extrabold tracking-wide text-muted uppercase">
            {formatIsoDate(item.nextDate, { month: 'short' })}
          </span>
          <span className="mt-0.5 text-sm leading-none font-extrabold text-ink">
            {formatIsoDate(item.nextDate, { day: 'numeric' })}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="break-words text-sm leading-tight font-extrabold text-ink">{item.title}</p>
            <Badge tone={badgeTone} compact>
              {item.subtitle}
            </Badge>
            {isToday && (
              <Badge tone="success" compact>
                Today
              </Badge>
            )}
          </div>
          <p className="mt-0.5 text-[0.7rem] leading-snug text-muted">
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
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {item.kind === 'birthday' || (item.kind === 'anniversary' && item.memberId) ? (
              <Link
                to="/family"
                className="inline-flex min-h-7 items-center rounded-lg text-[0.7rem] font-bold text-brand-strong underline-offset-4 hover:underline"
              >
                {item.kind === 'birthday' ? 'Manage birthday in Family' : 'Manage anniversary in Family'}
              </Link>
            ) : (
              event && (
                <>
                  <button
                    type="button"
                    onClick={() => openEditForm(event)}
                    className="inline-flex min-h-7 items-center gap-1 rounded-lg px-1.5 text-[0.7rem] font-bold text-muted hover:text-ink"
                    aria-label={`Edit ${event.title}`}
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                    Edit
                  </button>
                  {canDeleteEvent(event) && (
                    <button
                      type="button"
                      onClick={() => {
                        setActionError(null);
                        setDeleteTarget(event);
                      }}
                      className="inline-flex min-h-7 items-center gap-1 rounded-lg px-1.5 text-[0.7rem] font-bold text-muted hover:text-danger"
                      aria-label={`Delete ${event.title}`}
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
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
    <div className="space-y-4">
      <PageHeader
        eyebrow="Dates that matter"
        title="Calendar"
        description="A full month view plus upcoming birthdays, anniversaries and family events in one place."
        actions={
          <Button onClick={() => openAddForm(today)} disabled={formOpen}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add event
          </Button>
        }
      />

      {message && <Alert tone="success">{message}</Alert>}
      {actionError && <Alert tone="error">{actionError}</Alert>}

      {formOpen && (
        <Card className="p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-ink">{editingId ? 'Edit event' : 'Add a calendar event'}</h2>
              <p className="mt-0.5 text-xs leading-snug text-muted">
                Anniversaries repeat every year on the same date. Custom events happen once.
              </p>
            </div>
            <button
              type="button"
              onClick={closeForm}
              disabled={saving}
              aria-label="Close form"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-surface-3 hover:text-ink disabled:opacity-60"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {formError && (
            <Alert tone="error" className="mt-3">
              {formError}
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="mt-3 space-y-3" noValidate>
            <div className="grid gap-3 sm:grid-cols-2">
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
                  onChange={(value) =>
                    setForm((current) => ({ ...current, type: value as FamilyEventType }))
                  }
                  options={EVENT_TYPE_OPTIONS}
                />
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
            <div className="flex flex-col-reverse gap-2 pt-0.5 sm:flex-row sm:justify-end">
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
        <Card className="flex items-center justify-center gap-3 p-8 text-sm font-semibold text-muted">
          <Spinner />
          Loading the family calendar…
        </Card>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
          {/* Month calendar */}
          <Card className="p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="truncate text-base font-extrabold text-ink">
                  {formatIsoDate(monthIso(viewDate), { month: 'long', year: 'numeric' })}
                </h2>
                <p className="text-[0.7rem] text-muted">
                  {calendar.totalItems === 0
                    ? 'No dates this month'
                    : `${pluralize(calendar.totalItems, 'date')} this month`}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => moveMonth(-1)}
                  aria-label="Previous month"
                  title="Previous month"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-line text-muted hover:bg-surface-3 hover:text-ink"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={goToToday}
                  className="inline-flex h-9 items-center rounded-xl border border-line px-2.5 text-xs font-bold text-ink hover:bg-surface-3"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => moveMonth(1)}
                  aria-label="Next month"
                  title="Next month"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-line text-muted hover:bg-surface-3 hover:text-ink"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-7 gap-1 text-center" aria-hidden="true">
              {WEEKDAYS.map((weekday) => (
                <span key={weekday} className="py-0.5 text-[0.65rem] font-extrabold tracking-wide text-muted uppercase">
                  {weekday}
                </span>
              ))}
            </div>

            <div
              className="mt-1 grid grid-cols-7 gap-1"
              style={{ gridTemplateRows: `repeat(${weekCount}, minmax(0, auto))` }}
              aria-label="Month calendar"
            >
              {calendar.days.map((cell) => {
                const selected = selectedDate === cell.date;
                return (
                  <button
                    key={cell.date}
                    type="button"
                    onClick={() => selectDay(cell)}
                    aria-pressed={selected}
                    aria-label={`${formatIsoDate(cell.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}${
                      cell.items.length > 0 ? `, ${pluralize(cell.items.length, 'date')}` : ''
                    }`}
                    className={`flex min-h-[3.6rem] min-w-0 flex-col items-stretch gap-0.5 rounded-xl border p-1 text-left transition-colors sm:min-h-[4.9rem] sm:p-1.5 ${
                      selected
                        ? 'border-brand bg-brand-soft/40 ring-2 ring-brand/20'
                        : cell.inMonth
                          ? 'border-line bg-surface hover:border-brand/40'
                          : 'border-line bg-surface-2/40 hover:border-brand/40'
                    }`}
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center self-start rounded-full text-[0.68rem] font-extrabold ${
                        cell.isToday
                          ? 'bg-brand text-white'
                          : cell.inMonth
                            ? 'text-ink'
                            : 'text-muted'
                      }`}
                    >
                      {cell.day}
                    </span>

                    {/* Compact titles on larger screens */}
                    <span className="hidden min-w-0 flex-1 flex-col gap-0.5 overflow-hidden sm:flex">
                      {cell.items.slice(0, 2).map((item) => (
                        <span
                          key={item.key}
                          className={`truncate rounded px-1 py-0.5 text-[0.6rem] leading-tight font-bold ${KIND_CHIP[item.kind]} ${
                            cell.inMonth ? '' : 'opacity-70'
                          }`}
                        >
                          {item.title}
                        </span>
                      ))}
                      {cell.items.length > 2 && (
                        <span className="px-1 text-[0.6rem] leading-none font-bold text-muted">
                          +{cell.items.length - 2} more
                        </span>
                      )}
                    </span>

                    {/* Dots on phones to keep the grid compact */}
                    <span className="mt-auto flex flex-wrap gap-0.5 pt-0.5 sm:hidden">
                      {cell.items.slice(0, 4).map((item) => (
                        <span
                          key={item.key}
                          className={`h-1.5 w-1.5 rounded-full ${KIND_DOT[item.kind]} ${cell.inMonth ? '' : 'opacity-50'}`}
                        />
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-3 rounded-2xl border border-line bg-surface-2/50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-ink">
                  {selectedDay
                    ? formatIsoDate(selectedDay.date, { weekday: 'long', day: 'numeric', month: 'long' })
                    : selectedDate
                      ? formatIsoDate(selectedDate, { weekday: 'long', day: 'numeric', month: 'long' })
                      : 'Select a day'}
                </h3>
                {selectedDate && (
                  <Button variant="secondary" size="sm" onClick={() => openAddForm(selectedDate)} disabled={formOpen}>
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add on this day
                  </Button>
                )}
              </div>
              {selectedDay ? (
                selectedDay.items.length > 0 ? (
                  <ul className="mt-1 divide-y divide-line">{selectedDay.items.map(renderUpcomingItem)}</ul>
                ) : (
                  <p className="mt-1.5 text-xs leading-relaxed text-muted">
                    Nothing on this day yet. Add an event above, or add a birthday or anniversary in a family profile.
                  </p>
                )
              ) : (
                <p className="mt-1.5 text-xs leading-relaxed text-muted">
                  Tap a day to see its birthdays, anniversaries and events. Use the arrows to change month.
                </p>
              )}
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[0.65rem] font-bold text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-brand" aria-hidden="true" />
                Birthday
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
                Anniversary
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-muted" aria-hidden="true" />
                Event
              </span>
            </div>
          </Card>

          {/* Upcoming list */}
          <div className="space-y-3">
            <Card className="p-3.5 sm:p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold text-ink">Coming up</h2>
                  <p className="text-[0.7rem] text-muted">Sorted by the next date, starting today.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setReloadToken((value) => value + 1)}
                  disabled={loading}
                  className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl px-2 text-xs font-bold text-muted hover:text-ink disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                  Refresh
                </button>
              </div>

              {upcoming.length === 0 ? (
                <div className="mt-1">
                  <EmptyState
                    icon={CalendarDays}
                    title="No upcoming dates yet"
                    description="Add birthdays to family profiles or create an anniversary or custom event. Nothing is pre-filled."
                    compact
                    action={
                      <div className="flex flex-wrap justify-center gap-2">
                        <Link
                          to="/family"
                          className="inline-flex min-h-10 items-center justify-center rounded-2xl border border-line-strong bg-surface px-3.5 text-sm font-bold text-ink hover:bg-surface-2"
                        >
                          Add a profile
                        </Link>
                        <Button onClick={() => openAddForm(today)} disabled={formOpen}>
                          <Plus className="h-4 w-4" aria-hidden="true" />
                          Add event
                        </Button>
                      </div>
                    }
                  />
                </div>
              ) : (
                <ul className="mt-2 divide-y divide-line">{upcoming.map(renderUpcomingItem)}</ul>
              )}
            </Card>

            {past.length > 0 && (
              <Card className="p-3.5 sm:p-4">
                <h2 className="text-base font-extrabold text-ink">Past events</h2>
                <p className="mt-0.5 text-[0.7rem] text-muted">One-time events whose date has already passed.</p>
                <ul className="mt-2 divide-y divide-line">
                  {past.map((event) => (
                    <li key={event.id} className="flex items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <p className="break-words text-sm font-bold text-ink">{event.title}</p>
                        <p className="mt-0.5 text-[0.7rem] text-muted">
                          {formatIsoDate(event.date)} · {typeLabel(event.type)}
                          {event.notes ? ` · ${event.notes}` : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => openEditForm(event)}
                          aria-label={`Edit ${event.title}`}
                          title="Edit event"
                          className="flex h-8 w-8 items-center justify-center rounded-xl text-muted hover:bg-surface-3 hover:text-ink"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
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
                            className="flex h-8 w-8 items-center justify-center rounded-xl text-muted hover:bg-danger-soft hover:text-danger"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
        </div>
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
