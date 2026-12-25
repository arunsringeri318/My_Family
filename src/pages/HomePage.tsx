import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { collection, getCountFromServer, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import {
  ArrowRight,
  BellRing,
  CalendarHeart,
  Check,
  Circle,
  Cloud,
  KeyRound,
  MailPlus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import { Alert, Badge, Button, Card, EmptyState, PageHeader, Spinner } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { formatIsoDate, ROLE_LABEL, friendlyEmailName, initialsForName, pluralize } from '@/lib/format';
import { buildUpcoming } from '@/lib/calendar';
import { loadFamilyEvents, loadFamilyMembers } from '@/lib/family-data';
import { getFirebaseDb } from '@/lib/firebase';
import { canManageAccess, type FamilyCounts, type FamilyEvent, type FamilyMember } from '@/types/domain';

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function HomePage() {
  const location = useLocation();
  const { user, membership, refreshMembership } = useAuth();
  const online = useOnlineStatus();
  const family = membership?.family;
  const role = membership?.role;
  const manager = canManageAccess(role);
  const justJoined = Boolean((location.state as { justJoined?: boolean } | null)?.justJoined);

  const [counts, setCounts] = useState<FamilyCounts | null>(null);
  const [poojaMembers, setPoojaMembers] = useState<FamilyMember[] | null>(null);
  const [events, setEvents] = useState<FamilyEvent[] | null>(null);
  const [upcomingError, setUpcomingError] = useState(false);
  const [countsLoading, setCountsLoading] = useState(true);
  const [countsError, setCountsError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const loadCounts = useCallback(async () => {
    if (!family) return;
    setCountsLoading(true);
    setCountsError(null);
    setUpcomingError(false);
    try {
      const db = getFirebaseDb();
      const nowMs = Date.now();
      // Counts, names and events are fetched independently: a problem loading
      // one card should not blank the others.
      const [profilesResult, loginsResult, invitesResult, membersResult, eventsResult] = await Promise.allSettled([
        getCountFromServer(collection(db, 'families', family.id, 'members')),
        getCountFromServer(
          query(collection(db, 'families', family.id, 'directory'), where('status', '==', 'active')),
        ),
        manager
          ? getDocs(
              query(
                collection(db, 'invitations'),
                where('familyId', '==', family.id),
                orderBy('createdAt', 'desc'),
                limit(50),
              ),
            )
          : Promise.resolve(null),
        loadFamilyMembers(family.id),
        loadFamilyEvents(family.id),
      ]);

      if (membersResult.status === 'fulfilled') {
        setPoojaMembers(membersResult.value);
      } else {
        console.error('[home] members query failed', membersResult.reason);
        setPoojaMembers((current) => current ?? []);
      }
      if (eventsResult.status === 'fulfilled') {
        setEvents(eventsResult.value);
      } else {
        console.error('[home] events query failed', eventsResult.reason);
        setEvents((current) => current ?? []);
      }
      setUpcomingError(membersResult.status === 'rejected' || eventsResult.status === 'rejected');

      if (profilesResult.status === 'rejected') throw profilesResult.reason;
      if (loginsResult.status === 'rejected') throw loginsResult.reason;
      if (invitesResult.status === 'rejected') throw invitesResult.reason;
      const invitesResultValue = invitesResult.value;

      // Pending invitations are derived from the recent list so no extra
      // composite index (or privileged read for plain members) is required.
      let pendingInvitations = 0;
      if (invitesResultValue) {
        pendingInvitations = invitesResultValue.docs.filter((snapshot) => {
          if (snapshot.get('acceptedAt') != null || snapshot.get('revokedAt') != null) return false;
          const expiresAt: unknown = snapshot.get('expiresAt');
          const expiresMs =
            expiresAt && typeof (expiresAt as { toMillis?: () => number }).toMillis === 'function'
              ? (expiresAt as { toMillis: () => number }).toMillis()
              : 0;
          return expiresMs > nowMs;
        }).length;
      }

      setCounts({
        profiles: profilesResult.value.data().count,
        logins: loginsResult.value.data().count,
        pendingInvitations,
      });
    } catch (error) {
      console.error('[home] overview query failed', error);
      setCountsError('We could not refresh your family overview. Check your connection and try again.');
    } finally {
      setCountsLoading(false);
    }
  }, [family, manager]);

  useEffect(() => {
    // Fetching the overview from Firestore when the family changes or the user refreshes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadCounts();
  }, [loadCounts, reloadToken]);

  if (!family || !role) return null;

  const firstName = friendlyEmailName(user?.email);
  const inviteHref = '/settings/access?invite=1';
  const today = todayIso();
  const upcoming = buildUpcoming(poojaMembers ?? [], events ?? []).slice(0, 4);
  const upcomingLoading = countsLoading && poojaMembers === null && events === null;

  return (
    <div className="space-y-6">
      {justJoined && (
        <Alert tone="success" title={`Welcome to ${family.name}!`}>
          Your account is active. {manager ? 'Invite the rest of the family whenever you’re ready.' : 'You can now explore your family space.'}
        </Alert>
      )}

      {/* Hero */}
      <section className="bg-brand-gradient relative overflow-hidden rounded-[1.75rem] p-6 text-white shadow-float sm:p-8">
        <div className="pointer-events-none absolute -top-16 -right-10 h-56 w-56 rounded-full bg-white/15 blur-2xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-rose-950/25 blur-3xl" aria-hidden="true" />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold ring-1 ring-white/20 backdrop-blur">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {family.name} · Private family space
            </div>
            <h1 className="text-balance text-3xl leading-tight font-extrabold tracking-tight sm:text-4xl">
              {greeting()}, {firstName}.
            </h1>
            <p className="mt-3 max-w-xl text-pretty text-sm leading-relaxed text-white/85 sm:text-base">
              This is your family’s own corner of the internet — set up, private, and ready for the people who matter.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            {manager ? (
              <Link
                to={inviteHref}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-white px-4 py-2.5 text-sm font-extrabold text-brand-strong shadow-lg transition-transform hover:-translate-y-0.5"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                Invite family
              </Link>
            ) : (
              <Link
                to="/family"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-white px-4 py-2.5 text-sm font-extrabold text-brand-strong shadow-lg transition-transform hover:-translate-y-0.5"
              >
                <Users className="h-4 w-4" aria-hidden="true" />
                Visit Family
              </Link>
            )}
          </div>
        </div>
      </section>

      {countsError && (
        <Alert
          tone="error"
          action={
            <Button variant="secondary" size="sm" onClick={() => setReloadToken((value) => value + 1)} loading={countsLoading}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Try again
            </Button>
          }
        >
          {countsError}
        </Alert>
      )}

      {/* Stats — all tiles sit side by side on every screen size */}
      <section aria-label="Family overview" className="grid grid-cols-3 gap-2 sm:gap-4">
        <Card className="min-w-0 p-3 sm:p-5">
          <div className="flex items-start justify-between gap-1.5 sm:gap-3">
            <div className="min-w-0">
              <p className="text-[0.62rem] leading-tight font-bold tracking-wide text-muted uppercase sm:text-xs">
                Family profiles
              </p>
              <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-ink sm:mt-2 sm:text-3xl">
                {countsLoading && !counts ? '—' : (counts?.profiles ?? 0)}
              </p>
            </div>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-strong sm:h-10 sm:w-10 sm:rounded-2xl">
              <Users className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
            </div>
          </div>
          <p className="mt-1.5 text-[0.68rem] leading-snug text-muted sm:mt-2 sm:text-xs sm:leading-relaxed">
            Belonging to {family.name}
          </p>
        </Card>

        <Card className="min-w-0 p-3 sm:p-5">
          <div className="flex items-start justify-between gap-1.5 sm:gap-3">
            <div className="min-w-0">
              <p className="text-[0.62rem] leading-tight font-bold tracking-wide text-muted uppercase sm:text-xs">
                Active logins
              </p>
              <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-ink sm:mt-2 sm:text-3xl">
                {countsLoading && !counts ? '—' : (counts?.logins ?? 0)}
              </p>
            </div>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent sm:h-10 sm:w-10 sm:rounded-2xl">
              <KeyRound className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
            </div>
          </div>
          <p className="mt-1.5 text-[0.68rem] leading-snug text-muted sm:mt-2 sm:text-xs sm:leading-relaxed">
            People who can sign in right now
          </p>
        </Card>

        {manager ? (
          <Card className="min-w-0 p-3 sm:p-5">
            <div className="flex items-start justify-between gap-1.5 sm:gap-3">
              <div className="min-w-0">
                <p className="text-[0.62rem] leading-tight font-bold tracking-wide text-muted uppercase sm:text-xs">
                  Pending invites
                </p>
                <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-ink sm:mt-2 sm:text-3xl">
                  {countsLoading && !counts ? '—' : (counts?.pendingInvitations ?? 0)}
                </p>
              </div>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success sm:h-10 sm:w-10 sm:rounded-2xl">
                <MailPlus className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
              </div>
            </div>
            <Link
              to="/settings/access"
              className="mt-1.5 inline-flex items-center gap-1 rounded-lg text-[0.68rem] font-bold text-brand-strong underline-offset-4 hover:underline sm:mt-2 sm:text-xs"
            >
              Manage access
              <ArrowRight className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
            </Link>
          </Card>
        ) : (
          <Card className="min-w-0 p-3 sm:p-5">
            <div className="flex items-start justify-between gap-1.5 sm:gap-3">
              <div className="min-w-0">
                <p className="text-[0.62rem] leading-tight font-bold tracking-wide text-muted uppercase sm:text-xs">
                  Your access
                </p>
                <div className="mt-1.5 sm:mt-2.5">
                  <Badge tone="success" compact>
                    Active
                  </Badge>
                </div>
              </div>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success sm:h-10 sm:w-10 sm:rounded-2xl">
                <ShieldCheck className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
              </div>
            </div>
            <p className="mt-1.5 text-[0.68rem] leading-snug text-muted sm:mt-2 sm:text-xs sm:leading-relaxed">
              Signed in as {ROLE_LABEL[role]}
            </p>
          </Card>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        {/* Getting started */}
        <Card className="p-5 sm:p-6">
          <PageHeader eyebrow="Setup" title="Your family, step by step" />
          <ol className="mt-5 space-y-4">
            <li className="flex gap-3.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-success-soft text-success">
                <Check className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-extrabold text-ink">Create your family space</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted">
                  {family.name} is set up, with your account as {ROLE_LABEL[role]}.
                </p>
              </div>
            </li>

            <li className="flex gap-3.5">
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                  (counts?.logins ?? 1) > 1 || (counts?.pendingInvitations ?? 0) > 0
                    ? 'bg-success-soft text-success'
                    : 'bg-brand-soft text-brand-strong'
                }`}
              >
                <Check className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-extrabold text-ink">Invite the other family users</p>
                  {counts && counts.logins > 1 && <Badge tone="success">{pluralize(counts.logins, 'login')}</Badge>}
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-muted">
                  {manager
                    ? counts && counts.pendingInvitations > 0
                      ? `${pluralize(counts.pendingInvitations, 'invitation is', 'invitations are')} waiting to be accepted.`
                      : 'Each person gets their own login by verified email. Only invite people who need access.'
                    : 'An owner or admin can invite more family users whenever needed.'}
                </p>
                {manager && (!counts || counts.logins <= 1) && (
                  <Link
                    to={inviteHref}
                    className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-brand-soft px-3 py-1.5 text-xs font-extrabold text-brand-strong transition-colors hover:brightness-95"
                  >
                    <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    Send the first invitation
                  </Link>
                )}
              </div>
            </li>

            <li className="flex gap-3.5">
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                  (counts?.profiles ?? 0) > 0 ? 'bg-success-soft text-success' : 'bg-brand-soft text-brand-strong'
                }`}
              >
                {(counts?.profiles ?? 0) > 0 ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Circle className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-extrabold text-ink">Add family profiles</p>
                  {counts && counts.profiles > 0 ? (
                    <Badge tone="success">{pluralize(counts.profiles, 'profile')}</Badge>
                  ) : (
                    <Badge tone="neutral">Next</Badge>
                  )}
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-muted">
                  Names, contact details, birthdays and notes live in Family. Relationships between them build the
                  family tree.
                </p>
                <Link
                  to="/family"
                  className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-brand-soft px-3 py-1.5 text-xs font-extrabold text-brand-strong transition-colors hover:brightness-95"
                >
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  {(counts?.profiles ?? 0) > 0 ? 'Open Family' : 'Add the first profile'}
                </Link>
              </div>
            </li>

            <li className="flex gap-3.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-3 text-muted">
                <Circle className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-extrabold text-ink">Birthdays, tree, events &amp; reminders</p>
                  <Badge tone="brand">New</Badge>
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-muted">
                  Birthdays come from profiles; anniversaries and events live in Calendar; family to-dos live in
                  Settings. Private files are planned for later.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Link
                    to="/calendar"
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-brand-soft px-3 py-1.5 text-xs font-extrabold text-brand-strong transition-colors hover:brightness-95"
                  >
                    <CalendarHeart className="h-3.5 w-3.5" aria-hidden="true" />
                    Open Calendar
                  </Link>
                  <Link
                    to="/settings#reminders"
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-brand-soft px-3 py-1.5 text-xs font-extrabold text-brand-strong transition-colors hover:brightness-95"
                  >
                    <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                    Open Reminders
                  </Link>
                </div>
              </div>
            </li>
          </ol>
        </Card>

        <div className="space-y-6">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-line bg-brand-soft/60 px-5 py-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand-strong">
                  <Sparkles className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-extrabold text-ink">For Rituals</h2>
                  <p className="text-xs leading-relaxed text-muted">Names &amp; Nakshatra&apos;s</p>
                </div>
              </div>
              {poojaMembers && poojaMembers.length > 0 && <Badge tone="brand">{poojaMembers.length}</Badge>}
            </div>

            {countsLoading && !poojaMembers ? (
              <div className="flex items-center justify-center gap-2 px-5 py-6 text-sm font-semibold text-muted">
                <Spinner className="h-4 w-4" />
                Loading Nakshatra details…
              </div>
            ) : !poojaMembers || poojaMembers.length === 0 ? (
              <EmptyState
                icon={Sparkles}
                title="No family names yet"
                description="Add family profiles with their Nakshatra in Family and they will be listed here for rituals."
                action={
                  <Link
                    to="/family"
                    className="inline-flex min-h-10 items-center justify-center gap-2 rounded-2xl bg-brand-soft px-4 text-sm font-extrabold text-brand-strong transition-colors hover:brightness-95"
                  >
                    <Users className="h-4 w-4" aria-hidden="true" />
                    Open Family
                  </Link>
                }
              />
            ) : (
              <>
                <ul className="divide-y divide-line">
                  {poojaMembers.map((member) => (
                    <li key={member.id} className="flex items-center gap-3 px-5 py-3">
                      {member.photoDataUrl ? (
                        <img
                          src={member.photoDataUrl}
                          alt=""
                          className="h-9 w-9 shrink-0 rounded-xl border border-line object-cover"
                        />
                      ) : (
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-[0.7rem] font-extrabold text-brand-strong">
                          {initialsForName(member.fullName)}
                        </div>
                      )}
                      <p className="min-w-0 flex-1 truncate text-sm font-extrabold text-ink">{member.fullName}</p>
                      {member.nakshatra ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-brand-soft px-2.5 py-1 text-[0.7rem] font-extrabold text-brand-strong">
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          {member.nakshatra}
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full bg-surface-3 px-2.5 py-1 text-[0.7rem] font-bold text-muted">
                          Nakshatra not added
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
                <div className="border-t border-line px-5 py-3">
                  <Link
                    to="/family"
                    className="inline-flex items-center gap-1.5 rounded-lg text-xs font-extrabold text-brand-strong underline-offset-4 hover:underline"
                  >
                    Manage Nakshatra in Family
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </>
            )}
          </Card>

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-2 sm:px-5 sm:pt-5">
              <div className="min-w-0">
                <p className="text-[0.7rem] font-extrabold tracking-[0.18em] text-brand uppercase">Calendar</p>
                <h2 className="mt-1 text-xl font-extrabold tracking-tight text-ink">Coming up</h2>
              </div>
              <Link
                to="/calendar"
                aria-label="Open calendar"
                title="Open calendar"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-strong transition-colors hover:brightness-95"
              >
                <CalendarHeart className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
            {upcomingLoading ? (
              <div className="flex items-center justify-center gap-2 px-5 py-6 text-sm font-semibold text-muted">
                <Spinner className="h-4 w-4" />
                Loading upcoming dates…
              </div>
            ) : upcoming.length === 0 && upcomingError ? (
              <EmptyState
                icon={CalendarHeart}
                title="Upcoming dates could not be loaded"
                description="Check your connection and try refreshing the calendar."
                compact
                action={
                  <Link
                    to="/calendar"
                    className="inline-flex min-h-10 items-center justify-center gap-2 rounded-2xl bg-brand-soft px-4 text-sm font-extrabold text-brand-strong transition-colors hover:brightness-95"
                  >
                    <CalendarHeart className="h-4 w-4" aria-hidden="true" />
                    Open Calendar
                  </Link>
                }
              />
            ) : upcoming.length === 0 ? (
              <EmptyState
                icon={CalendarHeart}
                title="No upcoming dates yet"
                description="Birthdays from profiles, yearly anniversaries and custom family events will appear here once added."
                compact
                action={
                  <Link
                    to="/calendar"
                    className="inline-flex min-h-10 items-center justify-center gap-2 rounded-2xl bg-brand-soft px-4 text-sm font-extrabold text-brand-strong transition-colors hover:brightness-95"
                  >
                    <CalendarHeart className="h-4 w-4" aria-hidden="true" />
                    Open Calendar
                  </Link>
                }
              />
            ) : (
              <>
                <ul className="divide-y divide-line px-4 sm:px-5">
                  {upcoming.map((item) => {
                    const badgeTone =
                      item.kind === 'birthday' ? 'brand' : item.kind === 'anniversary' ? 'accent' : 'neutral';
                    const dotTone =
                      item.kind === 'birthday' ? 'bg-brand' : item.kind === 'anniversary' ? 'bg-accent' : 'bg-muted';
                    const detail =
                      item.kind === 'birthday'
                        ? item.years !== null && item.years > 0
                          ? `Turns ${item.years}`
                          : item.subtitle
                        : item.kind === 'anniversary'
                          ? item.years !== null && item.years > 0
                            ? `${pluralize(item.years, 'year')}`
                            : item.subtitle
                          : item.subtitle;
                    return (
                      <li key={item.key} className="flex items-center gap-2.5 py-2.5">
                        <div className="flex h-9 w-9 shrink-0 flex-col items-center justify-center rounded-xl bg-surface-2 text-center">
                          <span className="text-[0.58rem] leading-none font-extrabold tracking-wide text-muted uppercase">
                            {formatIsoDate(item.nextDate, { month: 'short' })}
                          </span>
                          <span className="mt-0.5 text-xs leading-none font-extrabold text-ink">
                            {formatIsoDate(item.nextDate, { day: 'numeric' })}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm leading-tight font-extrabold text-ink">{item.title}</p>
                          <p className="mt-0.5 flex items-center gap-1.5 truncate text-[0.7rem] leading-snug font-semibold text-muted">
                            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotTone}`} aria-hidden="true" />
                            {detail}
                            {item.nextDate === today ? ' · Today' : ''}
                          </p>
                        </div>
                        <span className="hidden shrink-0 sm:block">
                          <Badge tone={badgeTone} compact>
                            {item.subtitle}
                          </Badge>
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5 sm:px-5">
                  <Link
                    to="/calendar"
                    className="inline-flex items-center gap-1.5 rounded-lg text-xs font-extrabold text-brand-strong underline-offset-4 hover:underline"
                  >
                    Open full calendar
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                  <Link
                    to="/settings#reminders"
                    className="inline-flex items-center gap-1.5 rounded-lg text-xs font-bold text-muted underline-offset-4 hover:text-ink hover:underline"
                  >
                    <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                    Reminders
                  </Link>
                </div>
                {upcomingError && (
                  <p className="border-t border-line px-4 py-2 text-[0.68rem] text-muted sm:px-5">
                    Some upcoming dates could not be refreshed. Pull refresh or try again later.
                  </p>
                )}
              </>
            )}
          </Card>

          <Card className="p-5 sm:p-6">
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-success-soft text-success">
                <Cloud className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-extrabold text-ink">Cloud account</h2>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  {online
                    ? 'Connected. Sign-in, invitations and access changes are saved straight to your private Firebase project.'
                    : 'You are offline. You can look around, but invitations and access changes need a connection.'}
                </p>
                <p className="mt-3 rounded-xl bg-surface-2 px-3 py-2 text-[0.7rem] leading-relaxed font-semibold text-ink-soft">
                  Offline editing and automatic sync are planned for the sync milestone. Until then, save changes while
                  online.
                </p>
                <div className="mt-3 flex items-center gap-2 text-[0.7rem] font-bold text-success">
                  {countsLoading ? <Spinner className="h-3.5 w-3.5" /> : <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />}
                  {online ? 'Online' : 'Offline'}
                </div>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Quick add */}
      {manager && (
        <Link
          to={inviteHref}
          aria-label="Quick add: invite a family member"
          className="bg-brand-gradient fixed right-4 bottom-24 z-30 inline-flex min-h-14 items-center gap-2 rounded-full px-5 text-sm font-extrabold text-white shadow-float transition-transform hover:-translate-y-0.5 active:translate-y-0 lg:right-8 lg:bottom-8"
        >
          <UserPlus className="h-5 w-5" aria-hidden="true" />
          <span className="hidden sm:inline">Invite</span>
        </Link>
      )}

      {/* Touch-friendly refresh on small screens, kept subtle */}
      <div className="flex justify-center lg:hidden">
        <button
          type="button"
          onClick={() => {
            setReloadToken((value) => value + 1);
            void refreshMembership().catch(() => undefined);
          }}
          disabled={countsLoading}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl px-3 text-xs font-bold text-muted hover:text-ink disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${countsLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh overview
        </button>
      </div>
    </div>
  );
}
