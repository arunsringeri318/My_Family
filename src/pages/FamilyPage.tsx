import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Cake,
  Camera,
  ChevronDown,
  Droplet,
  ExternalLink,
  FileText,
  GraduationCap,
  Heart,
  LayoutGrid,
  LayoutTemplate,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  StickyNote,
  Table2,
  Trash2,
  Upload,
  UserPlus,
  UsersRound,
  X,
  type LucideIcon,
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
  Spinner,
  Textarea,
} from '@/components/ui';
import { Select, type SelectOption } from '@/components/Select';
import { useAuth } from '@/features/auth/auth-context';
import { ageFromIsoDate, formatIsoDate, initialsForName, pluralize } from '@/lib/format';
import { getFirestoreErrorMessage } from '@/lib/errors';
import {
  createFamilyMember,
  deleteFamilyMember,
  loadFamilyMembers,
  updateFamilyMember,
} from '@/lib/family-data';
import { fileToProfilePhoto, googleMapsUrl } from '@/lib/photo';
import {
  BLOOD_GROUPS,
  CUSTOM_FIELDS_MAX,
  CUSTOM_FIELD_LABEL_MAX,
  CUSTOM_FIELD_VALUE_MAX,
  GENDERS,
  MEMBER_ADDRESS_MAX,
  MEMBER_EMAIL_MAX,
  MEMBER_MEDIUM_TEXT_MAX,
  MEMBER_NAME_MAX,
  MEMBER_NOTES_MAX,
  MEMBER_PHONE_MAX,
  NAKSHATRAS,
  RAASHIS,
  type Gender,
} from '@/shared/validation';
import { canManageAccess, type FamilyMember } from '@/types/domain';

interface CustomFieldRow {
  label: string;
  value: string;
}

interface MemberFormState {
  fullName: string;
  bloodGroup: string;
  gender: string;
  dateOfBirth: string;
  anniversaryDate: string;
  nakshatra: string;
  raashi: string;
  qualification: string;
  phone: string;
  email: string;
  address: string;
  location: string;
  aadhaar: string;
  pan: string;
  passportNumber: string;
  drivingLicence: string;
  voterId: string;
  notes: string;
  photoDataUrl: string;
  customFields: CustomFieldRow[];
}

const GENDER_LABEL: Record<Gender, string> = {
  female: 'Female',
  male: 'Male',
  other: 'Other',
  prefer_not_to_say: 'Prefer not to say',
};

type ProfileViewMode = 'tile' | 'table' | 'big';

const PROFILE_VIEWS: Array<{ value: ProfileViewMode; label: string; icon: LucideIcon }> = [
  { value: 'tile', label: 'Tile', icon: LayoutGrid },
  { value: 'table', label: 'Table', icon: Table2 },
  { value: 'big', label: 'Big tiles', icon: LayoutTemplate },
];

const NOT_ADDED_OPTION: SelectOption = { value: '', label: 'Not added' };
const GENDER_OPTIONS: SelectOption[] = [
  NOT_ADDED_OPTION,
  ...GENDERS.map((gender) => ({ value: gender, label: GENDER_LABEL[gender] })),
];
const BLOOD_GROUP_OPTIONS: SelectOption[] = [
  NOT_ADDED_OPTION,
  ...BLOOD_GROUPS.map((group) => ({ value: group, label: group })),
];
const NAKSHATRA_OPTIONS: SelectOption[] = [
  NOT_ADDED_OPTION,
  ...NAKSHATRAS.map((nakshatra) => ({ value: nakshatra, label: nakshatra })),
];
const RAASHI_OPTIONS: SelectOption[] = [
  NOT_ADDED_OPTION,
  ...RAASHIS.map((raashi) => ({ value: raashi, label: raashi })),
];

function emptyForm(): MemberFormState {
  return {
    fullName: '',
    bloodGroup: '',
    gender: '',
    dateOfBirth: '',
    anniversaryDate: '',
    nakshatra: '',
    raashi: '',
    qualification: '',
    phone: '',
    email: '',
    address: '',
    location: '',
    aadhaar: '',
    pan: '',
    passportNumber: '',
    drivingLicence: '',
    voterId: '',
    notes: '',
    photoDataUrl: '',
    customFields: [],
  };
}

function formFromMember(member: FamilyMember): MemberFormState {
  return {
    fullName: member.fullName,
    bloodGroup: member.bloodGroup ?? '',
    gender: member.gender ?? '',
    dateOfBirth: member.dateOfBirth ?? '',
    anniversaryDate: member.anniversaryDate ?? '',
    nakshatra: member.nakshatra ?? '',
    raashi: member.raashi ?? '',
    qualification: member.qualification ?? '',
    phone: member.phone ?? '',
    email: member.email ?? '',
    address: member.address ?? '',
    location: member.location ?? '',
    aadhaar: member.aadhaar ?? '',
    pan: member.pan ?? '',
    passportNumber: member.passportNumber ?? '',
    drivingLicence: member.drivingLicence ?? '',
    voterId: member.voterId ?? '',
    notes: member.notes ?? '',
    photoDataUrl: member.photoDataUrl ?? '',
    customFields: member.customFields.map((field) => ({ label: field.label, value: field.value })),
  };
}

function Detail({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-2">
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" aria-hidden="true" />
      <div className="min-w-0">
        <dt className="text-[0.62rem] font-extrabold tracking-wide text-muted uppercase">{label}</dt>
        <dd className="break-words text-xs text-ink-soft">{children}</dd>
      </div>
    </div>
  );
}

function MemberFullDetails({
  member,
  stacked = false,
}: {
  member: FamilyMember;
  stacked?: boolean;
}) {
  const mapsUrl = googleMapsUrl(member.location);
  const hasIdentity = Boolean(
    member.aadhaar || member.pan || member.passportNumber || member.drivingLicence || member.voterId,
  );

  return (
    <>
            <dl className={`mt-2.5 grid ${stacked ? 'grid-cols-1' : 'grid-cols-2'} gap-x-2.5 gap-y-2`}>
              {member.dateOfBirth && (
                <Detail icon={Cake} label="Date of birth">
                  {formatIsoDate(member.dateOfBirth)}
                </Detail>
              )}
              {member.anniversaryDate && (
                <Detail icon={Heart} label="Anniversary">
                  {formatIsoDate(member.anniversaryDate)}
                </Detail>
              )}
              {member.nakshatra && (
                <Detail icon={Sparkles} label="Nakshatra">
                  {member.nakshatra}
                </Detail>
              )}
              {member.raashi && (
                <Detail icon={Sparkles} label="Raashi">
                  {member.raashi}
                </Detail>
              )}
              {member.qualification && (
                <Detail icon={GraduationCap} label="Qualification">
                  {member.qualification}
                </Detail>
              )}
              {member.phone && (
                <Detail icon={Phone} label="Phone">
                  {member.phone}
                </Detail>
              )}
              {member.email && (
                <Detail icon={Mail} label="Email">
                  {member.email}
                </Detail>
              )}
              {member.address && (
                <Detail icon={MapPin} label="Address">
                  {member.address}
                </Detail>
              )}
              {member.location && mapsUrl && (
                <div className={`${stacked ? '' : 'col-span-2'} flex items-start gap-2`}>
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" aria-hidden="true" />
                  <div className="min-w-0">
                    <dt className="text-[0.62rem] font-extrabold tracking-wide text-muted uppercase">
                      Google Maps location
                    </dt>
                    <dd className="break-words text-xs text-ink-soft">
                      <span className="block">{member.location}</span>
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="mt-0.5 inline-flex items-center gap-1 rounded-lg text-[0.7rem] font-extrabold text-brand-strong underline-offset-4 hover:underline"
                      >
                        Open in Google Maps
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </dd>
                  </div>
                </div>
              )}
            </dl>

            {hasIdentity && (
              <div className="mt-2.5 rounded-xl border border-line bg-surface-2/50 p-2.5">
                <p className="mb-1.5 flex items-center gap-1.5 text-[0.62rem] font-extrabold tracking-wide text-muted uppercase">
                  <FileText className="h-3 w-3" aria-hidden="true" />
                  Identity documents (family only)
                </p>
                <dl className={`grid ${stacked ? 'grid-cols-1' : 'grid-cols-2'} gap-x-2.5 gap-y-1.5 text-xs`}>
                  {member.aadhaar && (
                    <div>
                      <dt className="text-[0.62rem] font-bold text-muted">Aadhaar</dt>
                      <dd className="break-words text-ink-soft">{member.aadhaar}</dd>
                    </div>
                  )}
                  {member.pan && (
                    <div>
                      <dt className="text-[0.62rem] font-bold text-muted">PAN</dt>
                      <dd className="break-words text-ink-soft">{member.pan}</dd>
                    </div>
                  )}
                  {member.passportNumber && (
                    <div>
                      <dt className="text-[0.62rem] font-bold text-muted">Passport number</dt>
                      <dd className="break-words text-ink-soft">{member.passportNumber}</dd>
                    </div>
                  )}
                  {member.drivingLicence && (
                    <div>
                      <dt className="text-[0.62rem] font-bold text-muted">Driving licence</dt>
                      <dd className="break-words text-ink-soft">{member.drivingLicence}</dd>
                    </div>
                  )}
                  {member.voterId && (
                    <div>
                      <dt className="text-[0.62rem] font-bold text-muted">Voter ID</dt>
                      <dd className="break-words text-ink-soft">{member.voterId}</dd>
                    </div>
                  )}
                </dl>
              </div>
            )}

            {member.customFields.length > 0 && (
              <dl className={`mt-2.5 grid ${stacked ? 'grid-cols-1' : 'grid-cols-2'} gap-x-2.5 gap-y-1.5 text-xs`}>
                {member.customFields.map((field) => (
                  <div key={field.label}>
                    <dt className="text-[0.62rem] font-extrabold tracking-wide text-muted uppercase">
                      {field.label}
                    </dt>
                    <dd className="break-words whitespace-pre-line text-ink-soft">{field.value}</dd>
                  </div>
                ))}
              </dl>
            )}

            {member.notes && (
              <div className="mt-2.5 flex items-start gap-2">
                <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-[0.62rem] font-extrabold tracking-wide text-muted uppercase">Notes</p>
                  <p className="break-words whitespace-pre-line text-xs text-ink-soft">{member.notes}</p>
                </div>
              </div>
            )}
    </>
  );
}

export function FamilyPage() {
  const { user, membership } = useAuth();
  const family = membership?.family;
  const manager = canManageAccess(membership?.role);
  const [searchParams, setSearchParams] = useSearchParams();
  const editMemberId = searchParams.get('edit');

  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [viewMode, setViewMode] = useState<ProfileViewMode>('tile');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<MemberFormState>(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const formTopRef = useRef<HTMLDivElement | null>(null);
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

  useEffect(() => {
    if (!formOpen) return;
    // Jump to the profile photo and name whenever the add/edit form opens.
    const frame = requestAnimationFrame(() => {
      formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [formOpen, editingId]);

  useEffect(() => {
    if (!editMemberId || loading) return;
    const member = members.find((item) => item.id === editMemberId);
    if (!member) return;
    // Opening a member from a link (for example a family tree tile).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEditingId(member.id);
    setForm(formFromMember(member));
    setFormError(null);
    setMessage(null);
    setActionError(null);
    setFormOpen(true);
    setSearchParams({}, { replace: true });
  }, [editMemberId, loading, members, setSearchParams]);

  if (!user || !membership || !family) return null;

  function openAddForm() {
    setEditingId(null);
    setForm(emptyForm());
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
    if (saving || photoBusy) return;
    setFormOpen(false);
    setEditingId(null);
    setFormError(null);
  }

  function updateField<K extends keyof MemberFormState>(key: K, value: MemberFormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function updateCustomField(index: number, key: keyof CustomFieldRow, value: string) {
    setForm((current) => ({
      ...current,
      customFields: current.customFields.map((field, fieldIndex) =>
        fieldIndex === index ? { ...field, [key]: value } : field,
      ),
    }));
  }

  function addCustomField() {
    setForm((current) =>
      current.customFields.length >= CUSTOM_FIELDS_MAX
        ? current
        : { ...current, customFields: [...current.customFields, { label: '', value: '' }] },
    );
  }

  function removeCustomField(index: number) {
    setForm((current) => ({
      ...current,
      customFields: current.customFields.filter((_, fieldIndex) => fieldIndex !== index),
    }));
  }

  async function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setFormError(null);
    setPhotoBusy(true);
    try {
      const dataUrl = await fileToProfilePhoto(file);
      updateField('photoDataUrl', dataUrl);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'We could not prepare that photo. Try another image.');
    } finally {
      setPhotoBusy(false);
      input.value = '';
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || photoBusy) return;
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
      setForm(emptyForm());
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
        description="The people who make up your family — profiles, photos, birthdays, birth details, contact details, identity documents and notes in one private place."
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
        <div ref={formTopRef} className="scroll-mt-24">
        <Card className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-ink">{editingId ? 'Edit family member' : 'Add a family member'}</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                Only what you enter is saved — nothing is pre-filled or shared outside {family.name}. All fields are
                optional except the name.
              </p>
            </div>
            <button
              type="button"
              onClick={closeForm}
              disabled={saving || photoBusy}
              aria-label="Close form"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-surface-3 hover:text-ink disabled:opacity-60"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-6" noValidate>
            {/* Photo + name */}
            <section aria-label="Basic details" className="space-y-4">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <div className="relative h-20 w-20 shrink-0">
                  {form.photoDataUrl ? (
                    <img
                      src={form.photoDataUrl}
                      alt="Profile photo preview"
                      className="h-20 w-20 rounded-3xl border border-line object-cover shadow-sm"
                    />
                  ) : (
                    <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-dashed border-line-strong bg-surface-2 text-muted">
                      <Camera className="h-7 w-7" aria-hidden="true" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-line-strong bg-surface px-3.5 text-sm font-bold text-ink hover:bg-surface-2 ${
                        photoBusy ? 'pointer-events-none opacity-60' : ''
                      }`}
                    >
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      {photoBusy ? 'Preparing photo…' : form.photoDataUrl ? 'Change photo' : 'Upload photo'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        onChange={(event) => void handlePhotoChange(event)}
                        disabled={photoBusy}
                      />
                    </label>
                    {form.photoDataUrl && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => updateField('photoDataUrl', '')}
                        disabled={photoBusy}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Remove
                      </Button>
                    )}
                  </div>
                  <p className="text-xs leading-relaxed text-muted">
                    JPEG, PNG or WebP up to 8 MB. The photo is cropped square and compressed in your browser so it stays
                    small and private in Firestore — no Cloud Storage needed.
                  </p>
                </div>
              </div>

              <Field label="Full name" htmlFor="member-name">
                <Input
                  id="member-name"
                  value={form.fullName}
                  onChange={(event) => updateField('fullName', event.target.value)}
                  maxLength={MEMBER_NAME_MAX}
                  autoComplete="off"
                  placeholder="e.g. Asha Rao"
                  required
                />
              </Field>

              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Gender" htmlFor="member-gender" optional>
                  <Select
                    id="member-gender"
                    value={form.gender}
                    onChange={(value) => updateField('gender', value)}
                    options={GENDER_OPTIONS}
                  />
                </Field>
                <Field label="Blood group" htmlFor="member-blood" optional>
                  <Select
                    id="member-blood"
                    value={form.bloodGroup}
                    onChange={(value) => updateField('bloodGroup', value)}
                    options={BLOOD_GROUP_OPTIONS}
                  />
                </Field>
                <Field label="Qualification" htmlFor="member-qualification" optional>
                  <Input
                    id="member-qualification"
                    value={form.qualification}
                    onChange={(event) => updateField('qualification', event.target.value)}
                    maxLength={MEMBER_MEDIUM_TEXT_MAX}
                    autoComplete="off"
                    placeholder="e.g. B.E., M.Sc."
                  />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Date of birth" htmlFor="member-dob" optional hint="Used for birthdays in the calendar.">
                  <Input
                    id="member-dob"
                    type="date"
                    value={form.dateOfBirth}
                    onChange={(event) => updateField('dateOfBirth', event.target.value)}
                  />
                </Field>
                <Field
                  label="Anniversary date"
                  htmlFor="member-anniversary"
                  optional
                  hint="Used for anniversaries in the calendar."
                >
                  <Input
                    id="member-anniversary"
                    type="date"
                    value={form.anniversaryDate}
                    onChange={(event) => updateField('anniversaryDate', event.target.value)}
                  />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nakshatra" htmlFor="member-nakshatra" optional>
                  <Select
                    id="member-nakshatra"
                    value={form.nakshatra}
                    onChange={(value) => updateField('nakshatra', value)}
                    options={NAKSHATRA_OPTIONS}
                  />
                </Field>
                <Field label="Raashi" htmlFor="member-raashi" optional>
                  <Select
                    id="member-raashi"
                    value={form.raashi}
                    onChange={(value) => updateField('raashi', value)}
                    options={RAASHI_OPTIONS}
                  />
                </Field>
              </div>
            </section>

            {/* Contact */}
            <section aria-label="Contact details" className="space-y-4 border-t border-line pt-5">
              <h3 className="text-sm font-extrabold tracking-wide text-ink uppercase">Contact &amp; location</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Phone" htmlFor="member-phone" optional>
                  <Input
                    id="member-phone"
                    type="tel"
                    value={form.phone}
                    onChange={(event) => updateField('phone', event.target.value)}
                    maxLength={MEMBER_PHONE_MAX}
                    autoComplete="off"
                    placeholder="e.g. +91 98765 43210"
                  />
                </Field>
                <Field label="Email" htmlFor="member-email" optional>
                  <Input
                    id="member-email"
                    type="email"
                    value={form.email}
                    onChange={(event) => updateField('email', event.target.value)}
                    maxLength={MEMBER_EMAIL_MAX}
                    autoComplete="off"
                    placeholder="e.g. asha@example.com"
                  />
                </Field>
              </div>
              <Field label="Address" htmlFor="member-address" optional>
                <Input
                  id="member-address"
                  value={form.address}
                  onChange={(event) => updateField('address', event.target.value)}
                  maxLength={MEMBER_ADDRESS_MAX}
                  autoComplete="off"
                  placeholder="City or full address"
                />
              </Field>
              <Field
                label="Google Maps location"
                htmlFor="member-location"
                optional
                hint="An address, place name or a full Google Maps link. Opens as a Google Maps button on the profile."
              >
                <Input
                  id="member-location"
                  value={form.location}
                  onChange={(event) => updateField('location', event.target.value)}
                  maxLength={MEMBER_ADDRESS_MAX}
                  autoComplete="off"
                  placeholder="e.g. Jayanagar, Bengaluru or https://maps.app.goo.gl/…"
                />
              </Field>
            </section>

            {/* Identity documents */}
            <section aria-label="Identity documents" className="space-y-4 border-t border-line pt-5">
              <div>
                <h3 className="text-sm font-extrabold tracking-wide text-ink uppercase">Identity documents</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Optional and private to active members of {family.name}. Leave any field blank if you prefer not to
                  store it.
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Aadhaar" htmlFor="member-aadhaar" optional hint="12 digits; spaces and dashes are ignored.">
                  <Input
                    id="member-aadhaar"
                    value={form.aadhaar}
                    onChange={(event) => updateField('aadhaar', event.target.value)}
                    maxLength={20}
                    autoComplete="off"
                    inputMode="numeric"
                    placeholder="e.g. 1234 5678 9012"
                  />
                </Field>
                <Field label="PAN" htmlFor="member-pan" optional hint="10 characters, e.g. ABCDE1234F.">
                  <Input
                    id="member-pan"
                    value={form.pan}
                    onChange={(event) => updateField('pan', event.target.value.toUpperCase())}
                    maxLength={10}
                    autoComplete="off"
                    placeholder="e.g. ABCDE1234F"
                  />
                </Field>
                <Field label="Passport number" htmlFor="member-passport" optional>
                  <Input
                    id="member-passport"
                    value={form.passportNumber}
                    onChange={(event) => updateField('passportNumber', event.target.value.toUpperCase())}
                    maxLength={12}
                    autoComplete="off"
                    placeholder="e.g. M1234567"
                  />
                </Field>
                <Field label="Driving licence" htmlFor="member-dl" optional>
                  <Input
                    id="member-dl"
                    value={form.drivingLicence}
                    onChange={(event) => updateField('drivingLicence', event.target.value.toUpperCase())}
                    maxLength={30}
                    autoComplete="off"
                    placeholder="e.g. KA0120200012345"
                  />
                </Field>
                <Field label="Voter ID" htmlFor="member-voter" optional>
                  <Input
                    id="member-voter"
                    value={form.voterId}
                    onChange={(event) => updateField('voterId', event.target.value.toUpperCase())}
                    maxLength={20}
                    autoComplete="off"
                    placeholder="e.g. ABC1234567"
                  />
                </Field>
              </div>
            </section>

            {/* Notes */}
            <section aria-label="Notes" className="border-t border-line pt-5">
              <Field label="Notes" htmlFor="member-notes" optional hint="Anything the family should remember.">
                <Textarea
                  id="member-notes"
                  value={form.notes}
                  onChange={(event) => updateField('notes', event.target.value)}
                  maxLength={MEMBER_NOTES_MAX}
                  placeholder="Optional notes"
                />
              </Field>
            </section>

            {/* Custom fields */}
            <section aria-label="Custom fields" className="space-y-3 border-t border-line pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold tracking-wide text-ink uppercase">Custom fields</h3>
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    Add your own details, up to {CUSTOM_FIELDS_MAX} fields (for example Gotra, T-shirt size or favourite
                    food).
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={addCustomField}
                  disabled={form.customFields.length >= CUSTOM_FIELDS_MAX}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add field
                </Button>
              </div>
              {form.customFields.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-line-strong bg-surface-2/50 px-3.5 py-3 text-xs text-muted">
                  No custom fields added.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {form.customFields.map((field, index) => (
                    <div key={index} className="grid gap-2 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)_auto]">
                      <Input
                        value={field.label}
                        onChange={(event) => updateCustomField(index, 'label', event.target.value)}
                        maxLength={CUSTOM_FIELD_LABEL_MAX}
                        autoComplete="off"
                        placeholder="Label (e.g. Gotra)"
                        aria-label={`Custom field ${index + 1} label`}
                      />
                      <Input
                        value={field.value}
                        onChange={(event) => updateCustomField(index, 'value', event.target.value)}
                        maxLength={CUSTOM_FIELD_VALUE_MAX}
                        autoComplete="off"
                        placeholder="Value"
                        aria-label={`Custom field ${index + 1} value`}
                      />
                      <button
                        type="button"
                        onClick={() => removeCustomField(index)}
                        aria-label={`Remove custom field ${index + 1}`}
                        title="Remove field"
                        className="flex h-11 w-11 items-center justify-center justify-self-end rounded-xl text-muted transition-colors hover:bg-danger-soft hover:text-danger"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {formError && (
              <Alert tone="error" className="scroll-mt-24">
                {formError}
              </Alert>
            )}

            <div className="flex flex-col-reverse gap-2 border-t border-line pt-5 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={closeForm} disabled={saving || photoBusy}>
                Cancel
              </Button>
              <Button type="submit" loading={saving} disabled={photoBusy}>
                <Save className="h-4 w-4" aria-hidden="true" />
                {editingId ? 'Save changes' : 'Add family member'}
              </Button>
            </div>
          </form>
        </Card>
        </div>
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
            description="Add each person in your family with their name and, if you like, photo, birth details, contact details, identity documents and notes. Nothing is pre-filled."
            action={
              <Button onClick={openAddForm}>
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                Add the first person
              </Button>
            }
          />
        </Card>
      ) : (
        <section aria-label="Family profiles" className="space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-bold tracking-wide text-muted uppercase">
              {pluralize(members.length, 'profile')}
            </p>
            <div className="flex items-center gap-1.5">
              <div
                role="group"
                aria-label="Profile view"
                className="inline-flex items-center gap-0.5 rounded-xl bg-surface-3 p-0.5"
              >
                {PROFILE_VIEWS.map(({ value, label, icon: Icon }) => {
                  const active = viewMode === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-label={`${label} view`}
                      aria-pressed={active}
                      title={`${label} view`}
                      onClick={() => setViewMode(value)}
                      className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                        active
                          ? 'bg-surface text-brand-strong shadow-sm ring-1 ring-line'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </button>
                  );
                })}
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
          </div>

          {viewMode === 'table' ? (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[54rem] text-left text-xs">
                  <thead className="bg-surface-2 text-[0.62rem] tracking-wide text-muted uppercase">
                    <tr>
                      <th scope="col" className="px-3 py-2.5 font-extrabold">Name</th>
                      <th scope="col" className="px-3 py-2.5 font-extrabold">Birthday</th>
                      <th scope="col" className="px-3 py-2.5 font-extrabold">Gender</th>
                      <th scope="col" className="px-3 py-2.5 font-extrabold">Blood</th>
                      <th scope="col" className="px-3 py-2.5 font-extrabold">Nakshatra</th>
                      <th scope="col" className="px-3 py-2.5 font-extrabold">Raashi</th>
                      <th scope="col" className="px-3 py-2.5 font-extrabold">Phone</th>
                      <th scope="col" className="px-3 py-2.5 font-extrabold">Email</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-extrabold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {members.map((member) => {
                      const age = ageFromIsoDate(member.dateOfBirth);
                      return (
                        <tr key={member.id} className="align-middle">
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              {member.photoDataUrl ? (
                                <img
                                  src={member.photoDataUrl}
                                  alt=""
                                  className="h-8 w-8 shrink-0 rounded-lg border border-line object-cover"
                                />
                              ) : (
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-[0.62rem] font-extrabold text-brand-strong">
                                  {initialsForName(member.fullName)}
                                </div>
                              )}
                              <span className="font-extrabold text-ink">{member.fullName}</span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-muted">
                            {member.dateOfBirth
                              ? `${formatIsoDate(member.dateOfBirth, { day: 'numeric', month: 'short', year: 'numeric' })}${age !== null ? ` · ${pluralize(age, 'year')}` : ''}`
                              : '—'}
                          </td>
                          <td className="px-3 py-2.5 text-muted">
                            {member.gender ? GENDER_LABEL[member.gender] : '—'}
                          </td>
                          <td className="px-3 py-2.5 text-muted">{member.bloodGroup ?? '—'}</td>
                          <td className="px-3 py-2.5 text-muted">{member.nakshatra ?? '—'}</td>
                          <td className="px-3 py-2.5 text-muted">{member.raashi ?? '—'}</td>
                          <td className="px-3 py-2.5 text-muted">{member.phone ?? '—'}</td>
                          <td className="px-3 py-2.5 text-muted">{member.email ?? '—'}</td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center justify-end gap-0.5">
                              <button
                                type="button"
                                onClick={() => openEditForm(member)}
                                aria-label={`Edit ${member.fullName}`}
                                title="Edit profile"
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-3 hover:text-ink"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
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
                                  className="flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-danger-soft hover:text-danger"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : viewMode === 'big' ? (
            <div className="grid grid-cols-2 gap-2 sm:gap-3">
              {members.map((member) => {
                const age = ageFromIsoDate(member.dateOfBirth);
                const hasDetails = Boolean(
                  member.dateOfBirth ||
                    member.anniversaryDate ||
                    member.nakshatra ||
                    member.raashi ||
                    member.qualification ||
                    member.phone ||
                    member.email ||
                    member.address ||
                    member.location ||
                    member.aadhaar ||
                    member.pan ||
                    member.passportNumber ||
                    member.drivingLicence ||
                    member.voterId ||
                    member.customFields.length > 0 ||
                    member.notes,
                );
                return (
                  <Card key={member.id} className="flex min-w-0 flex-col overflow-hidden p-0">
                    <div className="relative flex flex-col items-center px-2.5 pt-3 text-center sm:px-4 sm:pt-4">
                      <div className="absolute top-2 right-2 flex items-center gap-0.5 rounded-xl border border-line bg-surface/90 p-0.5 shadow-sm backdrop-blur">
                        <button
                          type="button"
                          onClick={() => openEditForm(member)}
                          aria-label={`Edit ${member.fullName}`}
                          title="Edit profile"
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-3 hover:text-ink"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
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
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-muted transition-colors hover:bg-danger-soft hover:text-danger"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      {member.photoDataUrl ? (
                        <img
                          src={member.photoDataUrl}
                          alt={`${member.fullName} profile photo`}
                          className="aspect-square w-full max-w-40 rounded-2xl border border-line object-cover shadow-sm sm:max-w-48"
                        />
                      ) : (
                        <div className="flex aspect-square w-full max-w-40 items-center justify-center rounded-2xl bg-brand-soft text-3xl font-extrabold text-brand-strong sm:max-w-48 sm:text-4xl">
                          {initialsForName(member.fullName)}
                        </div>
                      )}

                      <h3 className="mt-2.5 break-words text-sm leading-tight font-extrabold text-ink sm:text-base">
                        {member.fullName}
                      </h3>
                      {(member.bloodGroup || member.gender) && (
                        <div className="mt-1 flex flex-wrap items-center justify-center gap-1">
                          {member.bloodGroup && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-danger-soft px-1.5 py-0.5 text-[0.6rem] leading-none font-extrabold text-danger">
                              <Droplet className="h-2.5 w-2.5" aria-hidden="true" />
                              {member.bloodGroup}
                            </span>
                          )}
                          {member.gender && (
                            <span className="inline-flex items-center rounded-full bg-surface-3 px-1.5 py-0.5 text-[0.6rem] leading-none font-extrabold text-ink-soft">
                              {GENDER_LABEL[member.gender]}
                            </span>
                          )}
                        </div>
                      )}
                      <p className="mt-1 text-[0.68rem] leading-snug font-semibold text-muted">
                        {member.dateOfBirth
                          ? `${formatIsoDate(member.dateOfBirth, { day: 'numeric', month: 'short', year: 'numeric' })}${age !== null ? ` · ${pluralize(age, 'year')}` : ''}`
                          : 'Birthday not added'}
                      </p>
                    </div>

                    <div className="mt-2 w-full border-t border-line px-2.5 pt-2 pb-3 text-left sm:px-4">
                      {hasDetails ? (
                        <details className="group">
                          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-lg text-[0.68rem] font-extrabold text-brand-strong select-none [&::-webkit-details-marker]:hidden">
                            <span>View details</span>
                            <ChevronDown
                              className="h-3.5 w-3.5 transition-transform group-open:rotate-180"
                              aria-hidden="true"
                            />
                          </summary>
                          <MemberFullDetails member={member} stacked />
                        </details>
                      ) : (
                        <p className="text-[0.68rem] text-muted">No contact details or notes added yet.</p>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          ) : (
          <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
            {members.map((member) => {
              const age = ageFromIsoDate(member.dateOfBirth);
              const mapsUrl = googleMapsUrl(member.location);
              const hasIdentity = Boolean(
                member.aadhaar || member.pan || member.passportNumber || member.drivingLicence || member.voterId,
              );
              const highlights = [
                member.phone,
                member.qualification,
                member.nakshatra ? `Nakshatra: ${member.nakshatra}` : null,
              ].filter(Boolean) as string[];
              const hasDetails = Boolean(
                member.dateOfBirth ||
                  member.anniversaryDate ||
                  member.nakshatra ||
                  member.raashi ||
                  member.qualification ||
                  member.phone ||
                  member.email ||
                  member.address ||
                  (member.location && mapsUrl) ||
                  hasIdentity ||
                  member.customFields.length > 0 ||
                  member.notes,
              );
              return (
                <Card key={member.id} className="flex flex-col p-3">
                  <div className="flex items-start gap-2.5">
                    {member.photoDataUrl ? (
                      <img
                        src={member.photoDataUrl}
                        alt={`${member.fullName} profile photo`}
                        className="h-11 w-11 shrink-0 rounded-xl border border-line object-cover"
                      />
                    ) : (
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-xs font-extrabold text-brand-strong">
                        {initialsForName(member.fullName)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="break-words text-sm leading-tight font-extrabold text-ink">{member.fullName}</h3>
                        {member.bloodGroup && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-danger-soft px-1.5 py-0.5 text-[0.6rem] leading-none font-extrabold text-danger">
                            <Droplet className="h-2.5 w-2.5" aria-hidden="true" />
                            {member.bloodGroup}
                          </span>
                        )}
                        {member.gender && (
                          <span className="inline-flex items-center rounded-full bg-surface-3 px-1.5 py-0.5 text-[0.6rem] leading-none font-extrabold text-ink-soft">
                            {GENDER_LABEL[member.gender]}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[0.7rem] leading-snug font-semibold text-muted">
                        {member.dateOfBirth
                          ? `${formatIsoDate(member.dateOfBirth, { day: 'numeric', month: 'short', year: 'numeric' })}${age !== null ? ` · ${pluralize(age, 'year')}` : ''}`
                          : 'Birthday not added'}
                      </p>
                      {highlights.length > 0 && (
                        <p className="mt-0.5 truncate text-[0.68rem] leading-snug text-muted" title={highlights.join(' · ')}>
                          {highlights.join(' · ')}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => openEditForm(member)}
                        aria-label={`Edit ${member.fullName}`}
                        title="Edit profile"
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-3 hover:text-ink"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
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
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-danger-soft hover:text-danger"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  {hasDetails ? (
                    <details className="group mt-2.5 border-t border-line pt-2">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-lg text-[0.68rem] font-extrabold text-brand-strong select-none [&::-webkit-details-marker]:hidden">
                        <span>View details</span>
                        <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden="true" />
                      </summary>

                      <MemberFullDetails member={member} />
                    </details>
                  ) : (
                    <p className="mt-2.5 border-t border-line pt-2 text-[0.68rem] text-muted">
                      No contact details or notes added yet.
                    </p>
                  )}
                </Card>
              );
            })}
          </div>
          )}
        </section>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.fullName ?? 'this profile'}?`}
        description="This removes the profile and its stored details from the family space. Relationships that mention this person should be cleaned up too. This cannot be undone."
        confirmLabel="Delete profile"
        busy={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />
    </div>
  );
}
