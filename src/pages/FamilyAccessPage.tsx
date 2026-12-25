import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import {
  ArrowLeft,
  Ban,
  Clock,
  Copy,
  Check,
  Crown,
  Link2,
  Mail,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  UserX,
  Users,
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
  type BadgeTone,
} from '@/components/ui';
import { Select, type SelectOption } from '@/components/Select';
import { useAuth } from '@/features/auth/auth-context';
import { addUserToFamily, inviteMember, manageFamilyUser, revokeInvitation } from '@/lib/family-client';
import { cn } from '@/lib/cn';
import { getErrorMessage } from '@/lib/errors';
import {
  ROLE_LABEL,
  STATUS_LABEL,
  formatDate,
  formatDateTime,
  initialsFor,
  roleLabel,
} from '@/lib/format';
import { getFirebaseDb } from '@/lib/firebase';
import { validateInvitationInput, type InviteRole } from '@/lib/validation';
import {
  canManageAccess,
  type FamilyUserDirectoryRow,
  type InvitationRow,
} from '@/types/domain';

type ConfirmKind = 'disable' | 'remove' | 'transfer';

interface ConfirmState {
  kind: ConfirmKind;
  person: FamilyUserDirectoryRow;
}

interface InviteResponse {
  id: string;
  email: string;
  role: InviteRole;
  expiresAt: string;
  createdAt: string;
  inviteUrl: string;
}

interface ShareableInvite {
  email: string;
  url: string;
  expiresAt: string;
}

interface RegisteredUserRow {
  user_id: string;
  email: string;
  display_name: string;
  created_at: string | null;
}

const ROLE_ORDER: Record<FamilyUserDirectoryRow['role'], number> = { owner: 0, admin: 1, member: 2 };

const INVITE_ROLE_OPTIONS: SelectOption[] = [
  { value: 'member', label: 'Member' },
  { value: 'admin', label: 'Admin' },
];

const INVITE_EXPIRY_OPTIONS: SelectOption[] = [
  { value: '1', label: '1 day' },
  { value: '3', label: '3 days' },
  { value: '7', label: '7 days' },
  { value: '14', label: '14 days' },
  { value: '30', label: '30 days' },
];

function timestampToIso(value: unknown): string | null {
  if (value && typeof (value as { toDate?: unknown }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return typeof value === 'string' ? value : null;
}

function invitationStatus(invitation: InvitationRow): { label: string; tone: BadgeTone } {
  if (invitation.accepted_at) return { label: 'Accepted', tone: 'success' };
  if (invitation.revoked_at) return { label: 'Revoked', tone: 'neutral' };
  if (new Date(invitation.expires_at).getTime() <= Date.now()) return { label: 'Expired', tone: 'warning' };
  return { label: 'Pending', tone: 'brand' };
}

export function FamilyAccessPage() {
  const { user, membership, refreshMembership } = useAuth();
  const [searchParams] = useSearchParams();
  const highlightInvite = searchParams.get('invite') === '1';

  const family = membership?.family;
  const actorRole = membership?.role;
  const manager = canManageAccess(actorRole);

  const [users, setUsers] = useState<FamilyUserDirectoryRow[]>([]);
  const [registeredUsers, setRegisteredUsers] = useState<RegisteredUserRow[]>([]);
  const [invitations, setInvitations] = useState<InvitationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<InviteRole>('member');
  const [inviteExpiry, setInviteExpiry] = useState('7');
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [inviteLink, setInviteLink] = useState<ShareableInvite | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const loadDirectory = useCallback(
    async (showSpinner: boolean) => {
      if (!family || !manager) return;
      if (showSpinner) setLoading(true);
      setLoadError(null);
      try {
        const db = getFirebaseDb();
        const [usersSnap, invitesSnap, registeredSnap] = await Promise.all([
          getDocs(collection(db, 'families', family.id, 'directory')),
          getDocs(
            query(
              collection(db, 'invitations'),
              where('familyId', '==', family.id),
              orderBy('createdAt', 'desc'),
              limit(30),
            ),
          ),
          getDocs(collection(db, 'users')),
        ]);

        const loadedUsers: FamilyUserDirectoryRow[] = usersSnap.docs
          .map((snapshot) => {
            const data = snapshot.data();
            const role: FamilyUserDirectoryRow['role'] =
              data.role === 'owner' || data.role === 'admin' ? data.role : 'member';
            const status: FamilyUserDirectoryRow['status'] =
              data.status === 'disabled' || data.status === 'removed' ? data.status : 'active';
            return {
              user_id: snapshot.id,
              email: typeof data.email === 'string' ? data.email : '',
              role,
              status,
              joined_at: timestampToIso(data.joinedAt),
              created_at: timestampToIso(data.createdAt) ?? '',
            };
          })
          .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.email.localeCompare(b.email));

        const loadedInvitations: InvitationRow[] = invitesSnap.docs.map((snapshot) => {
          const data = snapshot.data();
          return {
            id: snapshot.id,
            email: typeof data.email === 'string' ? data.email : '',
            role: data.role === 'admin' ? 'admin' : 'member',
            expires_at: timestampToIso(data.expiresAt) ?? '',
            accepted_at: timestampToIso(data.acceptedAt),
            revoked_at: timestampToIso(data.revokedAt),
            created_at: timestampToIso(data.createdAt) ?? '',
          };
        });

        const loadedRegistered: RegisteredUserRow[] = registeredSnap.docs
          .map((snapshot) => {
            const data = snapshot.data();
            return {
              user_id: snapshot.id,
              email: typeof data.email === 'string' ? data.email : '',
              display_name: typeof data.displayName === 'string' ? data.displayName : '',
              created_at: timestampToIso(data.createdAt),
            };
          })
          .filter((entry) => Boolean(entry.email))
          .sort((a, b) => a.email.localeCompare(b.email));

        setUsers(loadedUsers);
        setRegisteredUsers(loadedRegistered);
        setInvitations(loadedInvitations);
      } catch (error) {
        console.error('[access] directory load failed', error);
        setLoadError('We could not load family access right now. Check your connection and try again.');
      } finally {
        if (showSpinner) setLoading(false);
      }
    },
    [family, manager],
  );

  useEffect(() => {
    // Fetching the family directory from Firestore when the family changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadDirectory(true);
  }, [loadDirectory]);

  if (!user || !membership || !family || !actorRole) return null;

  if (!manager) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <PageHeader eyebrow="Owners & admins" title="Family access" />
        <Card>
          <EmptyState
            icon={ShieldAlert}
            title="Owner or admin access required"
            description="Only the family owner and admins can invite people or change access. Ask an owner or admin if you need something changed."
            action={
              <Link
                to="/settings"
                className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-line-strong bg-surface px-5 text-sm font-bold text-ink hover:bg-surface-2"
              >
                Back to Settings
              </Link>
            }
          />
        </Card>
      </div>
    );
  }

  async function handleInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInviteError(null);
    setActionMessage(null);
    setActionError(null);

    const parsed = validateInvitationInput({
      email: inviteEmail,
      role: inviteRole,
      expiresInDays: Number(inviteExpiry),
    });
    if (!parsed.ok) {
      setInviteError(parsed.error);
      return;
    }

    setInviting(true);
    try {
      const result: InviteResponse = await inviteMember({
        email: parsed.value.email,
        role: parsed.value.role,
        expiresInDays: parsed.value.expiresInDays,
      });
      setInviteEmail('');
      setLinkCopied(false);
      setInviteLink({ email: result.email, url: result.inviteUrl, expiresAt: result.expiresAt });
      setActionMessage(
        `Invitation created for ${result.email}. It expires in ${parsed.value.expiresInDays} days — copy the link below and send it to them directly.`,
      );
      await loadDirectory(false);
    } catch (error) {
      setInviteError(getErrorMessage(error, 'We could not create the invitation. Please try again.'));
    } finally {
      setInviting(false);
    }
  }

  async function copyInviteLink() {
    if (!inviteLink) return;
    try {
      await navigator.clipboard.writeText(inviteLink.url);
      setLinkCopied(true);
    } catch {
      // Clipboard access can be blocked; the link field stays selectable.
      setLinkCopied(false);
    }
  }

  async function revokePending(invitation: InvitationRow) {
    setActionMessage(null);
    setActionError(null);
    setBusyKey(`${invitation.id}:revoke`);
    try {
      if (!family) return;
      await revokeInvitation(family.id, invitation.id);
      if (inviteLink?.url.endsWith(invitation.id)) setInviteLink(null);
      setActionMessage(`Invitation for ${invitation.email} was revoked. Its link can no longer be used.`);
      await loadDirectory(false);
    } catch (error) {
      setActionError(getErrorMessage(error, 'We could not revoke that invitation. Please try again.'));
    } finally {
      setBusyKey(null);
    }
  }

  function canManageTarget(target: FamilyUserDirectoryRow): boolean {
    if (target.user_id === user?.uid || target.role === 'owner') return false;
    if (actorRole === 'owner') return true;
    // Admins can only manage plain members, not other admins.
    return target.role === 'member';
  }

  async function changeRole(target: FamilyUserDirectoryRow, nextRole: InviteRole) {
    if (!family || nextRole === target.role) return;
    setActionMessage(null);
    setActionError(null);
    setBusyKey(`${target.user_id}:role`);
    try {
      await manageFamilyUser({
        action: 'set_role',
        familyId: family.id,
        targetUserId: target.user_id,
        role: nextRole,
      });
      setActionMessage(`${target.email} is now ${nextRole === 'admin' ? 'an Admin' : 'a Member'}.`);
      await loadDirectory(false);
    } catch (error) {
      setActionError(getErrorMessage(error, 'We could not change that role. Please try again.'));
    } finally {
      setBusyKey(null);
    }
  }

  async function reactivate(target: FamilyUserDirectoryRow) {
    if (!family) return;
    setActionMessage(null);
    setActionError(null);
    setBusyKey(`${target.user_id}:status`);
    try {
      await manageFamilyUser({
        action: 'set_status',
        familyId: family.id,
        targetUserId: target.user_id,
        status: 'active',
      });
      setActionMessage(`${target.email} can sign in again.`);
      await loadDirectory(false);
    } catch (error) {
      setActionError(getErrorMessage(error, 'We could not restore that access. Please try again.'));
    } finally {
      setBusyKey(null);
    }
  }

  async function addRegisteredUser(candidate: RegisteredUserRow) {
    if (!family) return;
    setActionMessage(null);
    setActionError(null);
    setBusyKey(`${candidate.user_id}:add`);
    try {
      const added = await addUserToFamily({ familyId: family.id, targetUserId: candidate.user_id });
      setActionMessage(
        added.wasOwnerOfPreviousFamily
          ? `${candidate.email} was added to ${family.name}. Their active family now switches to ${family.name} when they sign in; their previous family no longer has an Owner.`
          : `${candidate.email} was added to ${family.name}. Their active family now switches to ${family.name} when they sign in.`,
      );
      await loadDirectory(false);
    } catch (error) {
      setActionError(getErrorMessage(error, 'We could not add that account to your family. Please try again.'));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleConfirm() {
    if (!confirmState || !family) return;
    const { kind, person } = confirmState;
    setActionMessage(null);
    setActionError(null);
    setConfirmBusy(true);

    try {
      if (kind === 'transfer') {
        await manageFamilyUser({
          action: 'transfer_ownership',
          familyId: family.id,
          targetUserId: person.user_id,
        });
        setActionMessage(
          `${person.email} is now the family Owner. You are now an Admin — only the owner can transfer ownership or change other admins.`,
        );
        await refreshMembership();
        await loadDirectory(false);
      } else {
        await manageFamilyUser({
          action: 'set_status',
          familyId: family.id,
          targetUserId: person.user_id,
          status: kind === 'remove' ? 'removed' : 'disabled',
        });
        setActionMessage(
          kind === 'remove'
            ? `${person.email} no longer has access. Any pending invitations for them were cancelled.`
            : `${person.email} is paused and cannot sign in until restored.`,
        );
        await loadDirectory(false);
      }
    } catch (error) {
      setActionError(getErrorMessage(error, 'We could not update that access. Please try again.'));
    } finally {
      setConfirmBusy(false);
      setConfirmState(null);
    }
  }

  const activeCount = users.filter((person) => person.status === 'active').length;
  const controlsLocked = busyKey !== null || confirmBusy;
  const confirmCopy = confirmState
    ? confirmState.kind === 'transfer'
      ? {
          title: 'Transfer family ownership?',
          confirmLabel: 'Transfer ownership',
          tone: 'danger' as const,
          description: (
            <>
              You will become an <strong className="font-bold text-ink">Admin</strong>, and{' '}
              <strong className="font-bold text-ink">{confirmState.person.email}</strong> will become the{' '}
              <strong className="font-bold text-ink">Owner</strong> of {family.name}. Only the new owner can transfer
              ownership back or change other admins. This takes effect immediately.
            </>
          ),
        }
      : confirmState.kind === 'remove'
        ? {
            title: `Remove ${confirmState.person.email}?`,
            confirmLabel: 'Remove access',
            tone: 'danger' as const,
            description: (
              <>
                They will lose access immediately and any pending invitations for their email will be cancelled. Their
                account remains, and you can invite them again later with a new invitation.
              </>
            ),
          }
        : {
            title: `Pause ${confirmState.person.email}’s access?`,
            confirmLabel: 'Disable access',
            tone: 'danger' as const,
            description: (
              <>
                They will not be able to sign in or see family data while disabled. You can restore their access from
                this page at any time.
              </>
            ),
          }
    : null;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        eyebrow="Owners & admins"
        title="Family access"
        description="Invite people with their own verified login, decide what they can do, and keep access current."
        actions={
          <>
            <Link
              to="/settings"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-line-strong bg-surface px-4 text-sm font-bold text-ink hover:bg-surface-2"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Settings
            </Link>
            <Button variant="secondary" onClick={() => void loadDirectory(true)} loading={loading}>
              {!loading && <RefreshCw className="h-4 w-4" aria-hidden="true" />}
              Refresh
            </Button>
          </>
        }
      />

      {actionMessage && <Alert tone="success">{actionMessage}</Alert>}
      {actionError && <Alert tone="error">{actionError}</Alert>}
      {loadError && (
        <Alert
          tone="error"
          action={
            <Button variant="secondary" size="sm" onClick={() => void loadDirectory(true)}>
              Try again
            </Button>
          }
        >
          {loadError}
        </Alert>
      )}

      {/* Invite */}
      <Card className={cn('p-5 sm:p-6', highlightInvite && 'ring-2 ring-brand/25')}>
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand-strong">
            <UserPlus className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-ink">Invite someone</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              Each invitation creates a single-use link tied to the invited email address. My Family doesn’t send
              invitation emails yet — copy the link after creating it and share it directly (WhatsApp, SMS or your own
              email). Only an account signed in as that exact email after verifying it can accept.
            </p>
          </div>
        </div>

        <form onSubmit={handleInvite} noValidate className="mt-5 space-y-4">
          {inviteError && <Alert tone="error">{inviteError}</Alert>}

          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_150px_150px]">
            <Field label="Email address" htmlFor="invite-email">
              <Input
                id="invite-email"
                type="email"
                inputMode="email"
                autoComplete="off"
                placeholder="name@example.com"
                value={inviteEmail}
                onChange={(event) => setInviteEmail(event.target.value)}
                disabled={inviting}
                autoFocus={highlightInvite}
              />
            </Field>
            <Field label="Role" htmlFor="invite-role">
              <Select
                id="invite-role"
                value={inviteRole}
                onChange={(value) => setInviteRole(value as InviteRole)}
                disabled={inviting}
                options={INVITE_ROLE_OPTIONS}
              />
            </Field>
            <Field label="Expires in" htmlFor="invite-expiry">
              <Select
                id="invite-expiry"
                value={inviteExpiry}
                onChange={setInviteExpiry}
                disabled={inviting}
                options={INVITE_EXPIRY_OPTIONS}
              />
            </Field>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs leading-relaxed text-muted">
              <strong className="font-bold text-ink-soft">Members</strong> manage shared family data.{' '}
              <strong className="font-bold text-ink-soft">Admins</strong> also invite and manage members. Only the
              Owner can transfer ownership.
            </p>
            <Button type="submit" loading={inviting} className="shrink-0">
              {!inviting && <Send className="h-4 w-4" aria-hidden="true" />}
              Create invitation
            </Button>
          </div>
        </form>

        {inviteLink && (
          <div className="mt-5 rounded-2xl border border-success/25 bg-success-soft/50 p-4">
            <div className="flex items-start gap-3">
              <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-extrabold text-ink">Share this invitation link</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted">
                  For <strong className="font-bold text-ink-soft">{inviteLink.email}</strong>. Expires{' '}
                  {formatDate(inviteLink.expiresAt)}. Anyone with the link can open it, but only that email address can
                  accept it.
                </p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <label className="sr-only" htmlFor="invite-link">
                    Invitation link for {inviteLink.email}
                  </label>
                  <Input
                    id="invite-link"
                    readOnly
                    value={inviteLink.url}
                    onFocus={(event) => event.currentTarget.select()}
                    className="font-mono text-xs"
                  />
                  <Button type="button" variant="secondary" onClick={() => void copyInviteLink()} className="shrink-0">
                    {linkCopied ? (
                      <Check className="h-4 w-4 text-success" aria-hidden="true" />
                    ) : (
                      <Copy className="h-4 w-4" aria-hidden="true" />
                    )}
                    {linkCopied ? 'Copied' : 'Copy link'}
                  </Button>
                </div>
                {!linkCopied && (
                  <p className="mt-2 text-[0.7rem] leading-relaxed text-muted">
                    If the copy button is blocked by your browser, select the link above and copy it manually.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </Card>

      {/* People with access */}
      <Card>
        <div className="flex flex-col gap-2 border-b border-line px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <h2 className="text-lg font-extrabold text-ink">People with access</h2>
            <p className="mt-0.5 text-xs text-muted">
              {activeCount} active {activeCount === 1 ? 'login' : 'logins'} · {users.length} total{' '}
              {users.length === 1 ? 'account' : 'accounts'}
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-bold text-muted">
            <Users className="h-4 w-4" aria-hidden="true" />
            {family.name}
          </div>
        </div>

        {loading && users.length === 0 ? (
          <div className="flex items-center justify-center gap-3 px-5 py-12 text-sm font-semibold text-muted">
            <Spinner />
            Loading family access…
          </div>
        ) : users.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No accounts found"
            description="This should not happen for an active family. Try refreshing the page."
          />
        ) : (
          <ul className="divide-y divide-line">
            {users.map((person) => {
              const isSelf = person.user_id === user.uid;
              const targetManageable = canManageTarget(person);
              const canChangeRole = targetManageable && person.status === 'active';
              const canToggleStatus = targetManageable && person.status !== 'removed';
              const canRemove = targetManageable && person.status !== 'removed';
              const canTransfer =
                actorRole === 'owner' && !isSelf && person.status === 'active' && person.role !== 'owner';
              const statusTone: BadgeTone =
                person.status === 'active' ? 'success' : person.status === 'disabled' ? 'warning' : 'danger';
              const hasControls = canChangeRole || canToggleStatus || canRemove || canTransfer;

              let quietNote: string | null = null;
              if (!hasControls) {
                if (isSelf) quietNote = 'This is you';
                else if (person.role === 'owner') quietNote = 'Family owner';
                else if (actorRole === 'admin' && person.role === 'admin') quietNote = 'Only the owner can change an admin';
                else if (person.status === 'removed') quietNote = 'Invite again to restore access';
              }

              return (
                <li key={person.user_id} className="flex flex-col gap-3 px-5 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex min-w-0 items-center gap-3.5">
                    <div
                      className={cn(
                        'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-xs font-extrabold',
                        person.status === 'active'
                          ? person.role === 'owner'
                            ? 'bg-brand-soft text-brand-strong'
                            : 'bg-accent-soft text-accent'
                          : 'bg-surface-3 text-muted',
                      )}
                    >
                      {initialsFor(person.email)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="truncate text-sm font-extrabold text-ink" title={person.email}>
                          {person.email}
                        </p>
                        {isSelf && <span className="text-[0.68rem] font-bold text-muted">(you)</span>}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <Badge tone={person.role === 'owner' ? 'brand' : person.role === 'admin' ? 'accent' : 'neutral'}>
                          {person.role === 'owner' && <Crown className="h-3 w-3" aria-hidden="true" />}
                          {ROLE_LABEL[person.role]}
                        </Badge>
                        <Badge tone={statusTone}>{STATUS_LABEL[person.status]}</Badge>
                        <span className="text-[0.68rem] text-muted">Joined {formatDate(person.joined_at)}</span>
                      </div>
                    </div>
                  </div>

                  {hasControls ? (
                    <div className="flex flex-wrap items-center gap-2 pl-[3.625rem] lg:shrink-0 lg:justify-end lg:pl-0">
                      {canChangeRole && (
                        <label className="sr-only" htmlFor={`role-${person.user_id}`}>
                          Role for {person.email}
                        </label>
                      )}
                      {canChangeRole && (
                        <div className="w-32 shrink-0">
                          <Select
                            id={`role-${person.user_id}`}
                            value={person.role}
                            disabled={controlsLocked}
                            onChange={(value) => void changeRole(person, value as InviteRole)}
                            options={INVITE_ROLE_OPTIONS}
                            size="sm"
                          />
                        </div>
                      )}

                      {canToggleStatus && person.status === 'active' && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setConfirmState({ kind: 'disable', person })}
                          disabled={controlsLocked}
                        >
                          <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                          Disable
                        </Button>
                      )}

                      {canToggleStatus && person.status === 'disabled' && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => void reactivate(person)}
                          loading={busyKey === `${person.user_id}:status`}
                          disabled={controlsLocked}
                        >
                          {busyKey !== `${person.user_id}:status` && <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                          Restore access
                        </Button>
                      )}

                      {canRemove && (
                        <Button
                          variant="soft-danger"
                          size="sm"
                          onClick={() => setConfirmState({ kind: 'remove', person })}
                          disabled={controlsLocked}
                        >
                          <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                          Remove
                        </Button>
                      )}

                      {canTransfer && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmState({ kind: 'transfer', person })}
                          disabled={controlsLocked}
                          className="text-brand-strong"
                        >
                          <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                          Transfer ownership
                        </Button>
                      )}
                    </div>
                  ) : (
                    quietNote && <p className="pl-[3.625rem] text-xs font-semibold text-muted lg:shrink-0 lg:pl-0">{quietNote}</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {/* All logged-in users */}
      <Card>
        <div className="flex items-center justify-between border-b border-line px-5 py-5 sm:px-6">
          <div>
            <h2 className="text-lg font-extrabold text-ink">All logged-in users</h2>
            <p className="mt-0.5 text-xs text-muted">
              {registeredUsers.length} registered {registeredUsers.length === 1 ? 'login' : 'logins'} · add any account
              to {family.name}, even if they joined separately or by invitation elsewhere
            </p>
          </div>
          <Users className="h-5 w-5 text-brand" aria-hidden="true" />
        </div>

        {loading && registeredUsers.length === 0 ? (
          <div className="flex items-center justify-center gap-3 px-5 py-10 text-sm font-semibold text-muted">
            <Spinner />
            Loading logged-in users…
          </div>
        ) : registeredUsers.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No logged-in users found yet"
            description="Every verified account that signs in to My Family appears here, whether it created its own family or joined through an invitation."
          />
        ) : (
          <ul className="divide-y divide-line">
            {registeredUsers.map((candidate) => {
              const familyMember = users.find((person) => person.user_id === candidate.user_id);
              const isSelf = candidate.user_id === user.uid;
              const adding = busyKey === `${candidate.user_id}:add`;
              return (
                <li
                  key={candidate.user_id}
                  className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-[0.68rem] font-extrabold text-brand-strong">
                      {initialsFor(candidate.email)}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-extrabold text-ink" title={candidate.email}>
                        {candidate.email}
                      </p>
                      <p className="mt-0.5 text-[0.68rem] text-muted">
                        {candidate.display_name ? `${candidate.display_name} · ` : ''}
                        {isSelf ? 'You' : 'Logged in with My Family'}
                      </p>
                    </div>
                  </div>

                  {familyMember ? (
                    <div className="flex items-center gap-2 pl-12 sm:pl-0">
                      <Badge tone="success">In this family</Badge>
                      <span className="text-[0.68rem] font-bold text-muted">{ROLE_LABEL[familyMember.role]}</span>
                    </div>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void addRegisteredUser(candidate)}
                      loading={adding}
                      disabled={controlsLocked}
                      className="self-start pl-2 sm:self-auto"
                    >
                      {!adding && <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />}
                      Add to family
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <p className="border-t border-line px-5 py-3 text-[0.68rem] leading-relaxed text-muted sm:px-6">
          Adding a login that already belongs to another family moves their active family to {family.name}. Their login
          and password stay the same. If they owned that previous family, it will have no Owner afterward, so transfer
          ownership there first if another member needs to manage it.
        </p>
      </Card>

      {/* Invitation history */}
      <Card>
        <div className="flex items-center justify-between border-b border-line px-5 py-5 sm:px-6">
          <div>
            <h2 className="text-lg font-extrabold text-ink">Invitations</h2>
            <p className="mt-0.5 text-xs text-muted">Recent invitations for {family.name}</p>
          </div>
          <Mail className="h-5 w-5 text-brand" aria-hidden="true" />
        </div>

        {invitations.length === 0 ? (
          <EmptyState
            icon={Mail}
            title="No invitations yet"
            description="Use the form above to invite the first family user. Invitation status will be tracked here."
          />
        ) : (
          <ul className="divide-y divide-line">
            {invitations.map((invitation) => {
              const status = invitationStatus(invitation);
              return (
                <li key={invitation.id} className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-ink" title={invitation.email}>
                      {invitation.email}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
                      <span>{roleLabel(invitation.role)}</span>
                      <span aria-hidden="true">·</span>
                      <span>Invited {formatDate(invitation.created_at)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {invitation.accepted_at
                          ? `Accepted ${formatDateTime(invitation.accepted_at)}`
                          : `Expires ${formatDate(invitation.expires_at)}`}
                      </span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 self-start sm:self-center">
                    <Badge tone={status.tone}>{status.label}</Badge>
                    {!invitation.accepted_at && !invitation.revoked_at && status.label === 'Pending' && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void revokePending(invitation)}
                        loading={busyKey === `${invitation.id}:revoke`}
                        disabled={controlsLocked}
                      >
                        {busyKey !== `${invitation.id}:revoke` && <Ban className="h-3.5 w-3.5" aria-hidden="true" />}
                        Revoke
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="border-t border-line px-5 py-3.5 text-xs leading-relaxed text-muted sm:px-6">
          <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-success" aria-hidden="true" />
          Inviting the same email again cancels the earlier pending link. Pausing or removing an account also cancels
          every pending invitation for that email.
        </p>
      </Card>

      <ConfirmDialog
        open={confirmState !== null}
        title={confirmCopy?.title ?? ''}
        description={confirmCopy?.description ?? ''}
        confirmLabel={confirmCopy?.confirmLabel}
        tone={confirmCopy?.tone ?? 'danger'}
        busy={confirmBusy}
        onConfirm={() => void handleConfirm()}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
