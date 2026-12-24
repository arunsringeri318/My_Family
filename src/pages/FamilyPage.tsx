import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Cake,
  Droplet,
  Mail,
  MapPin,
  Pencil,
  Phone,
  RefreshCw,
  Save,
  StickyNote,
  Trash2,
  UserPlus,
  UsersRound,
  X,
} from 'lucide-react';
import {
  Alert,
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
import { ageFromIsoDate, formatIsoDate, initialsForName, pluralize } from '@/lib/format';
import { getFirestoreErrorMessage } from '@/lib/errors';
import {
  createFamilyMember,
  deleteFamilyMember,
  loadFamilyMembers,
  updateFamilyMember,
} from '@/lib/family-data';
import { BLOOD_GROUPS } from '@/shared/validation';
import { canManageAccess, type FamilyMember } from '@/types/domain';

interface MemberFormState {
  fullName: string;
  bloodGroup: string;
  dateOfBirth: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
}

const EMPTY_FORM: MemberFormState = {
  fullName: '',
  bloodGroup: '',
  dateOfBirth: '',
  phone: '',
  email: '',
  address: '',
  notes: '',
};

function formFromMember(member: FamilyMember): MemberFormState {
  return {
    fullName: member.fullName,
    bloodGroup: member.bloodGroup ?? '',
    dateOfBirth: member.dateOfBirth ?? '',
    phone: member.phone ?? '',
    email: member.email ?? '',
    address: member.address ?? '',
    notes: member.notes ?? '',
  };
}

export function FamilyPage() {
  const { user, membership } = useAuth();
  const family = membership?.family;
  const manager = canManageAccess(membership?.role);

  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<MemberFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<FamilyMember | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadMembers = useCallback(
    async (showSpinner: boolean) => {
      if (!family) return;
      if (showSpinner) setLoading(true);
      setLoadError(null);
      try {
        setMembers(await loadFamilyMembers(family.id));
      } catch (error) {
        console.error('[family] profiles load failed', error);
        setLoadError(getFirestoreErrorMessage(error, 'We could not load family profiles right now. Please try again.'));
      } finally {
        if (showSpinner) setLoading(false);
      }
    },
    [family],
  );

  useEffect(() => {
    // Fetching profiles from Firestore when the family or refresh token changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadMembers(true);
  }, [family, reloadToken, loadMembers]);

  if (!user || !membership || !family) return null;

  function openAddForm() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setMessage(null);
    setActionError(null);
    setFormOpen(true);
  }

  function openEditForm(member: FamilyMember) {
    setEditingId(member.id);
    setForm(formFromMember(member));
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

  function updateField<K extends keyof MemberFormState>(key: K, value: MemberFormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setFormError(null);
    setSaving(true);
    try {
      if (editingId) {
        await updateFamilyMember(family!.id, editingId, form);
        setMessage('Profile updated.');
      } else {
        await createFamilyMember(family!.id, form);
        setMessage('Family member added.');
      }
      setFormOpen(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
      await loadMembers(false);
    } catch (error) {
      setFormError(getFirestoreErrorMessage(error, 'We could not save this profile. Please try again.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setActionError(null);
    try {
      await deleteFamilyMember(family!.id, deleteTarget.id);
      setDeleteTarget(null);
      setMessage(`${deleteTarget.fullName} was removed from the family profiles.`);
      await loadMembers(false);
    } catch (error) {
      setActionError(getFirestoreErrorMessage(error, 'We could not delete this profile. Please try again.'));
    } finally {
      setDeleting(false);
    }
  }

  const canDelete = (member: FamilyMember) => manager || member.createdBy === user?.uid;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="People"
        title="Family"
        description="The people who make up your family — profiles, contact details, birthdays and notes in one private place."
        actions={
          <Button onClick={openAddForm} disabled={formOpen}>
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Add person
          </Button>
        }
      />

      {message && <Alert tone="success">{message}</Alert>}
      {actionError && <Alert tone="error">{actionError}</Alert>}

      {formOpen && (
        <Card className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-ink">{editingId ? 'Edit family member' : 'Add a family member'}</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                Only what you enter is saved — nothing is pre-filled or shared outside {family.name}.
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
            <Field label="Full name" htmlFor="member-name">
              <Input
                id="member-name"
                value={form.fullName}
                onChange={(event) => updateField('fullName', event.target.value)}
                maxLength={80}
                autoComplete="off"
                placeholder="e.g. Asha Rao"
                required
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Blood group" htmlFor="member-blood" optional hint="Shown on the profile for quick reference in emergencies.">
                <Select
                  id="member-blood"
                  value={form.bloodGroup}
                  onChange={(event) => updateField('bloodGroup', event.target.value)}
                >
                  <option value="">Not added</option>
                  {BLOOD_GROUPS.map((group) => (
                    <option key={group} value={group}>
                      {group}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Date of birth" htmlFor="member-dob" optional hint="Used for birthday reminders in the calendar.">
                <Input
                  id="member-dob"
                  type="date"
                  value={form.dateOfBirth}
                  onChange={(event) => updateField('dateOfBirth', event.target.value)}
                />
              </Field>
              <Field label="Phone" htmlFor="member-phone" optional>
                <Input
                  id="member-phone"
                  type="tel"
                  value={form.phone}
                  onChange={(event) => updateField('phone', event.target.value)}
                  maxLength={30}
                  autoComplete="off"
                  placeholder="e.g. +91 98765 43210"
                />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Email" htmlFor="member-email" optional>
                <Input
                  id="member-email"
                  type="email"
                  value={form.email}
                  onChange={(event) => updateField('email', event.target.value)}
                  maxLength={120}
                  autoComplete="off"
                  placeholder="e.g. asha@example.com"
                />
              </Field>
              <Field label="Address" htmlFor="member-address" optional>
                <Input
                  id="member-address"
                  value={form.address}
                  onChange={(event) => updateField('address', event.target.value)}
                  maxLength={300}
                  autoComplete="off"
                  placeholder="City or full address"
                />
              </Field>
            </div>

            <Field label="Notes" htmlFor="member-notes" optional hint="Birthday wishes, medical notes or anything the family should remember.">
              <Textarea
                id="member-notes"
                value={form.notes}
                onChange={(event) => updateField('notes', event.target.value)}
                maxLength={1000}
                placeholder="Optional notes"
              />
            </Field>

            <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={closeForm} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                <Save className="h-4 w-4" aria-hidden="true" />
                {editingId ? 'Save changes' : 'Add family member'}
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

      {loading && members.length === 0 ? (
        <Card className="flex items-center justify-center gap-3 p-10 text-sm font-semibold text-muted">
          <Spinner />
          Loading family profiles…
        </Card>
      ) : members.length === 0 ? (
        <Card>
          <EmptyState
            icon={UsersRound}
            title="No family profiles yet"
            description="Add each person in your family with their name and, if you like, contact details, birthday, address and notes. Nothing is pre-filled."
            action={
              <Button onClick={openAddForm}>
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                Add the first person
              </Button>
            }
          />
        </Card>
      ) : (
        <section aria-label="Family profiles" className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-bold tracking-wide text-muted uppercase">
              {pluralize(members.length, 'profile')}
            </p>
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

          <div className="grid gap-4 sm:grid-cols-2">
            {members.map((member) => {
              const age = ageFromIsoDate(member.dateOfBirth);
              return (
                <Card key={member.id} className="flex flex-col p-5">
                  <div className="flex items-start gap-3.5">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-sm font-extrabold text-brand-strong">
                      {initialsForName(member.fullName)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-base font-extrabold text-ink">{member.fullName}</h3>
                        {member.bloodGroup && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-[0.68rem] font-extrabold text-danger">
                            <Droplet className="h-3 w-3" aria-hidden="true" />
                            {member.bloodGroup}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs font-semibold text-muted">
                        {member.dateOfBirth
                          ? `${formatIsoDate(member.dateOfBirth, { day: 'numeric', month: 'long', year: 'numeric' })}${age !== null ? ` · ${pluralize(age, 'year')}` : ''}`
                          : 'Birthday not added'}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditForm(member)}
                        aria-label={`Edit ${member.fullName}`}
                        title="Edit profile"
                        className="flex h-9 w-9 items-center justify-center rounded-xl text-muted transition-colors hover:bg-surface-3 hover:text-ink"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      {canDelete(member) && (
                        <button
                          type="button"
                          onClick={() => {
                            setActionError(null);
                            setDeleteTarget(member);
                          }}
                          aria-label={`Delete ${member.fullName}`}
                          title="Delete profile"
                          className="flex h-9 w-9 items-center justify-center rounded-xl text-muted transition-colors hover:bg-danger-soft hover:text-danger"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  <dl className="mt-4 space-y-2 text-sm">
                    {member.bloodGroup && (
                      <div className="flex items-start gap-2.5">
                        <Droplet className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
                        <div>
                          <dt className="sr-only">Blood group</dt>
                          <dd className="text-ink-soft">Blood group {member.bloodGroup}</dd>
                        </div>
                      </div>
                    )}
                    {member.dateOfBirth && (
                      <div className="flex items-start gap-2.5">
                        <Cake className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                        <div>
                          <dt className="sr-only">Date of birth</dt>
                          <dd className="text-ink-soft">{formatIsoDate(member.dateOfBirth)}</dd>
                        </div>
                      </div>
                    )}
                    {member.phone && (
                      <div className="flex items-start gap-2.5">
                        <Phone className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                        <div>
                          <dt className="sr-only">Phone</dt>
                          <dd className="break-words text-ink-soft">{member.phone}</dd>
                        </div>
                      </div>
                    )}
                    {member.email && (
                      <div className="flex items-start gap-2.5">
                        <Mail className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                        <div className="min-w-0">
                          <dt className="sr-only">Email</dt>
                          <dd className="break-all text-ink-soft">{member.email}</dd>
                        </div>
                      </div>
                    )}
                    {member.address && (
                      <div className="flex items-start gap-2.5">
                        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                        <div className="min-w-0">
                          <dt className="sr-only">Address</dt>
                          <dd className="break-words text-ink-soft">{member.address}</dd>
                        </div>
                      </div>
                    )}
                    {member.notes && (
                      <div className="flex items-start gap-2.5">
                        <StickyNote className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                        <div className="min-w-0">
                          <dt className="sr-only">Notes</dt>
                          <dd className="break-words whitespace-pre-line text-ink-soft">{member.notes}</dd>
                        </div>
                      </div>
                    )}
                    {!member.phone && !member.email && !member.address && !member.notes && !member.dateOfBirth && !member.bloodGroup && (
                      <p className="text-xs text-muted">No contact details or notes added yet.</p>
                    )}
                  </dl>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.fullName ?? 'this profile'}?`}
        description="This removes the profile from the family space. Relationships that mention this person should be cleaned up too. This cannot be undone."
        confirmLabel="Delete profile"
        busy={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />
    </div>
  );
}
