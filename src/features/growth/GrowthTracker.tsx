import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Baby,
  ChevronDown,
  Pencil,
  Plus,
  RefreshCw,
  Ruler,
  Save,
  Trash2,
  TrendingUp,
  Weight,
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
  Spinner,
  Textarea,
} from '@/components/ui';
import { Select, type SelectOptionGroup } from '@/components/Select';
import { useAuth } from '@/features/auth/auth-context';
import {
  createFamilyGrowthEntry,
  deleteFamilyGrowthEntry,
  loadFamilyGrowthEntries,
  loadFamilyMembers,
  updateFamilyGrowthEntry,
} from '@/lib/family-data';
import { getFirestoreErrorMessage } from '@/lib/errors';
import { formatIsoDate, initialsForName, pluralize } from '@/lib/format';
import {
  formatGrowthValue,
  groupGrowthEntries,
  latestGrowthChange,
  normalizeInfantKey,
  type GrowthField,
} from '@/lib/growth';
import {
  CUSTOM_FIELDS_MAX,
  CUSTOM_FIELD_LABEL_MAX,
  CUSTOM_FIELD_VALUE_MAX,
  GROWTH_HEIGHT_MAX_CM,
  GROWTH_HEIGHT_MIN_CM,
  GROWTH_INFANT_NAME_MAX,
  GROWTH_NOTES_MAX,
  GROWTH_WEIGHT_MAX_KG,
  GROWTH_WEIGHT_MIN_KG,
} from '@/shared/validation';
import { canManageAccess, type FamilyMember, type GrowthEntry } from '@/types/domain';

const OTHER_NAME_VALUE = '__other__';

interface GrowthFieldRow {
  label: string;
  value: string;
}

interface GrowthFormState {
  infantName: string;
  date: string;
  weight: string;
  height: string;
  notes: string;
  customFields: GrowthFieldRow[];
}

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function emptyForm(infantName = ''): GrowthFormState {
  return { infantName, date: todayIso(), weight: '', height: '', notes: '', customFields: [] };
}

function formFromEntry(entry: GrowthEntry): GrowthFormState {
  return {
    infantName: entry.infantName,
    date: entry.date,
    weight: entry.weightKg === null ? '' : String(entry.weightKg),
    height: entry.heightCm === null ? '' : String(entry.heightCm),
    notes: entry.notes ?? '',
    customFields: entry.customFields.map((field) => ({ label: field.label, value: field.value })),
  };
}

function GrowthMetric({
  field,
  latest,
  entries,
}: {
  field: GrowthField;
  latest: GrowthEntry;
  entries: GrowthEntry[];
}) {
  const isWeight = field === 'weightKg';
  const value = latest[field];
  const unit = isWeight ? 'kg' : 'cm';
  const change = latestGrowthChange(entries, field);
  const Icon = isWeight ? Weight : Ruler;
  return (
    <div className="rounded-2xl border border-line bg-surface-2/50 p-3">
      <p className="flex items-center gap-1.5 text-[0.68rem] font-extrabold tracking-wide text-muted uppercase">
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        {isWeight ? 'Weight' : 'Height'}
      </p>
      <p className="mt-1 text-xl leading-none font-extrabold text-ink">{formatGrowthValue(value, unit)}</p>
      <p className="mt-1.5 flex items-center gap-1 text-[0.7rem] leading-snug font-semibold text-muted">
        {value === null ? (
          'Not recorded in the latest entry'
        ) : change === null ? (
          'First reading'
        ) : (
          <>
            {change !== 0 && (
              <TrendingUp
                className={`h-3 w-3 shrink-0 ${change < 0 ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            )}
            {change > 0 ? '+' : ''}
            {formatGrowthValue(change, unit)} since previous
          </>
        )}
      </p>
    </div>
  );
}

export function GrowthTracker() {
  const { user, membership } = useAuth();
  const family = membership?.family;
  const manager = canManageAccess(membership?.role);

  const [entries, setEntries] = useState<GrowthEntry[]>([]);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [customNameMode, setCustomNameMode] = useState(false);
  const [form, setForm] = useState<GrowthFormState>(() => emptyForm());
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GrowthEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(
    async (showSpinner: boolean) => {
      if (!family) return;
      if (showSpinner) setLoading(true);
      setLoadError(null);
      try {
        // Names come from family profiles, so load them together with the entries.
        const [growthEntries, familyMembers] = await Promise.all([
          loadFamilyGrowthEntries(family.id),
          loadFamilyMembers(family.id),
        ]);
        setEntries(growthEntries);
        setMembers(familyMembers);
      } catch (error) {
        console.error('[growth] load failed', error);
        setLoadError(
          getFirestoreErrorMessage(error, 'We could not load growth measurements right now. Please try again.'),
        );
      } finally {
        if (showSpinner) setLoading(false);
      }
    },
    [family],
  );

  useEffect(() => {
    // Fetching growth entries from Firestore when the family changes or the user refreshes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadData(true);
  }, [family, reloadToken, loadData]);

  if (!user || !membership || !family) return null;

  const groups = groupGrowthEntries(entries);
  // The infant dropdown is filled automatically from family profiles, plus any
  // names already used in growth entries that do not match a profile yet.
  const profileNames = [...new Set(members.map((member) => member.fullName.trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  );
  const profileKeys = new Set(profileNames.map(normalizeInfantKey));
  const previousNames = groups
    .map((group) => group.infantName)
    .filter((name) => !profileKeys.has(normalizeInfantKey(name)))
    .sort((a, b) => a.localeCompare(b));
  const nameOptions = [...profileNames, ...previousNames];
  const nameByKey = new Map<string, string>();
  for (const name of previousNames) nameByKey.set(normalizeInfantKey(name), name);
  // Profile spellings take priority over older free-text spellings.
  for (const name of profileNames) nameByKey.set(normalizeInfantKey(name), name);
  const hasNameOptions = nameOptions.length > 0;
  const resolveName = (name: string) => nameByKey.get(normalizeInfantKey(name)) ?? name;

  const canDelete = (entry: GrowthEntry) => manager || entry.createdBy === user.uid;

  function openAddForm(infantName = '') {
    setEditingId(null);
    setCustomNameMode(false);
    setForm(emptyForm(resolveName(infantName)));
    setFormError(null);
    setMessage(null);
    setActionError(null);
    setFormOpen(true);
  }

  function openEditForm(entry: GrowthEntry) {
    setEditingId(entry.id);
    setCustomNameMode(false);
    setForm({ ...formFromEntry(entry), infantName: resolveName(entry.infantName) });
    setFormError(null);
    setMessage(null);
    setActionError(null);
    setFormOpen(true);
  }

  function closeForm() {
    if (saving) return;
    setFormOpen(false);
    setEditingId(null);
    setCustomNameMode(false);
    setFormError(null);
  }

  function handleInfantSelect(value: string) {
    if (value === OTHER_NAME_VALUE) {
      setCustomNameMode(true);
      setForm((current) => ({ ...current, infantName: '' }));
      return;
    }
    setForm((current) => ({ ...current, infantName: value }));
  }

  function updateCustomField(index: number, key: keyof GrowthFieldRow, value: string) {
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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setFormError(null);
    setSaving(true);
    try {
      const payload = {
        infantName: form.infantName,
        date: form.date,
        weightKg: form.weight,
        heightCm: form.height,
        customFields: form.customFields,
        notes: form.notes,
      };
      if (editingId) {
        await updateFamilyGrowthEntry(family!.id, editingId, payload);
        setMessage('Growth measurement updated.');
      } else {
        await createFamilyGrowthEntry(family!.id, payload);
        setMessage('Growth measurement added.');
      }
      setFormOpen(false);
      setEditingId(null);
      setCustomNameMode(false);
      setForm(emptyForm());
      await loadData(false);
    } catch (error) {
      setFormError(getFirestoreErrorMessage(error, 'We could not save this measurement. Please try again.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setActionError(null);
    try {
      await deleteFamilyGrowthEntry(family!.id, deleteTarget.id);
      setDeleteTarget(null);
      setMessage('Growth measurement deleted.');
      await loadData(false);
    } catch (error) {
      setActionError(getFirestoreErrorMessage(error, 'We could not delete this measurement. Please try again.'));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-3">
      <Card className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">
              <Baby className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-ink">Infant growth tracker</h2>
              <p className="mt-0.5 max-w-xl text-xs leading-relaxed text-muted">
                Record weight, height and your own measurements for babies and children. Each infant gets a simple
                history showing how they are growing over time.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2 self-start">
            <Button size="sm" onClick={() => openAddForm()} disabled={formOpen}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add measurement
            </Button>
            <button
              type="button"
              onClick={() => setReloadToken((value) => value + 1)}
              disabled={loading}
              aria-label="Refresh growth measurements"
              title="Refresh"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-muted hover:bg-surface-3 hover:text-ink disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>
          </div>
        </div>

        {message && (
          <Alert tone="success" className="mt-3">
            {message}
          </Alert>
        )}
        {actionError && (
          <Alert tone="error" className="mt-3">
            {actionError}
          </Alert>
        )}
        {loadError && (
          <Alert
            tone="error"
            className="mt-3"
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setReloadToken((value) => value + 1)}
                loading={loading}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Try again
              </Button>
            }
          >
            {loadError}
          </Alert>
        )}
      </Card>

      {formOpen && (
        <Card className="p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-ink">
                {editingId ? 'Edit growth measurement' : 'Add a growth measurement'}
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-muted">
                Use one entry per check-up or weigh-in. Weight and height are optional, but add at least one
                measurement.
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

          <form onSubmit={handleSubmit} className="mt-3 space-y-3" noValidate>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Infant’s name" htmlFor="growth-infant">
                {hasNameOptions && !customNameMode ? (
                  <>
                    <Select
                      id="growth-infant"
                      value={form.infantName}
                      onChange={handleInfantSelect}
                      aria-required
                      groups={[
                        {
                          label: '',
                          options: [{ value: '', label: 'Select infant', disabled: true }],
                        },
                        ...(profileNames.length > 0
                          ? [
                              {
                                label: 'Family profiles',
                                options: profileNames.map((name) => ({ value: name, label: name })),
                              },
                            ]
                          : []),
                        ...(previousNames.length > 0
                          ? [
                              {
                                label: 'Used in growth tracker',
                                options: previousNames.map((name) => ({ value: name, label: name })),
                              },
                            ]
                          : []),
                        {
                          label: '',
                          options: [{ value: OTHER_NAME_VALUE, label: 'Other name…' }],
                        },
                      ] satisfies SelectOptionGroup[]}
                    />
                    <p className="text-xs leading-relaxed text-muted">
                      Names are loaded automatically from your family profiles.
                    </p>
                  </>
                ) : (
                  <>
                    <Input
                      id="growth-infant"
                      value={form.infantName}
                      onChange={(event) => setForm((current) => ({ ...current, infantName: event.target.value }))}
                      maxLength={GROWTH_INFANT_NAME_MAX}
                      autoComplete="off"
                      placeholder="e.g. Aarav"
                      required
                    />
                    {hasNameOptions ? (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomNameMode(false);
                          setForm((current) => ({ ...current, infantName: '' }));
                        }}
                        className="text-xs font-bold text-brand hover:underline"
                      >
                        Choose from family list
                      </button>
                    ) : (
                      <p className="text-xs leading-relaxed text-muted">
                        No family profiles yet. Add profiles in the Family tab to fill this dropdown automatically, or
                        type a name here.
                      </p>
                    )}
                  </>
                )}
              </Field>
              <Field label="Measurement date" htmlFor="growth-date">
                <Input
                  id="growth-date"
                  type="date"
                  value={form.date}
                  onChange={(event) => setForm((current) => ({ ...current, date: event.target.value }))}
                  required
                />
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Weight (kg)" htmlFor="growth-weight" optional>
                <Input
                  id="growth-weight"
                  type="number"
                  inputMode="decimal"
                  min={GROWTH_WEIGHT_MIN_KG}
                  max={GROWTH_WEIGHT_MAX_KG}
                  step="0.01"
                  value={form.weight}
                  onChange={(event) => setForm((current) => ({ ...current, weight: event.target.value }))}
                  placeholder="e.g. 4.25"
                />
              </Field>
              <Field label="Height (cm)" htmlFor="growth-height" optional>
                <Input
                  id="growth-height"
                  type="number"
                  inputMode="decimal"
                  min={GROWTH_HEIGHT_MIN_CM}
                  max={GROWTH_HEIGHT_MAX_CM}
                  step="0.1"
                  value={form.height}
                  onChange={(event) => setForm((current) => ({ ...current, height: event.target.value }))}
                  placeholder="e.g. 54.5"
                />
              </Field>
            </div>

            <Field label="Notes" htmlFor="growth-notes" optional>
              <Textarea
                id="growth-notes"
                value={form.notes}
                onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
                maxLength={GROWTH_NOTES_MAX}
                placeholder="Optional details, for example doctor’s advice or next check-up"
                className="min-h-20"
              />
            </Field>

            <section aria-label="Custom measurements" className="space-y-2.5 border-t border-line pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-extrabold tracking-wide text-ink uppercase">Custom measurements</h3>
                  <p className="mt-0.5 text-[0.68rem] leading-relaxed text-muted">
                    Add your own fields, up to {CUSTOM_FIELDS_MAX} (for example head circumference, feeding or teeth).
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
                <p className="rounded-xl border border-dashed border-line-strong bg-surface-2/50 px-3 py-2.5 text-xs text-muted">
                  No custom measurements added.
                </p>
              ) : (
                <div className="space-y-2">
                  {form.customFields.map((field, index) => (
                    <div key={index} className="grid gap-2 sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)_auto]">
                      <Input
                        value={field.label}
                        onChange={(event) => updateCustomField(index, 'label', event.target.value)}
                        maxLength={CUSTOM_FIELD_LABEL_MAX}
                        autoComplete="off"
                        placeholder="Label (e.g. Head circumference)"
                        aria-label={`Custom measurement ${index + 1} label`}
                        className="min-h-11 rounded-xl px-3 py-2 text-sm"
                      />
                      <Input
                        value={field.value}
                        onChange={(event) => updateCustomField(index, 'value', event.target.value)}
                        maxLength={CUSTOM_FIELD_VALUE_MAX}
                        autoComplete="off"
                        placeholder="Value (e.g. 38 cm)"
                        aria-label={`Custom measurement ${index + 1} value`}
                        className="min-h-11 rounded-xl px-3 py-2 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => removeCustomField(index)}
                        aria-label={`Remove custom measurement ${index + 1}`}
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

            {formError && <Alert tone="error">{formError}</Alert>}

            <div className="flex flex-col-reverse gap-2 pt-0.5 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={closeForm} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                <Save className="h-4 w-4" aria-hidden="true" />
                {editingId ? 'Save changes' : 'Add measurement'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {loading && entries.length === 0 ? (
        <Card className="flex items-center justify-center gap-3 p-8 text-sm font-semibold text-muted">
          <Spinner />
          Loading growth measurements…
        </Card>
      ) : groups.length === 0 ? (
        <Card>
          <EmptyState
            icon={Baby}
            title="No growth measurements yet"
            description="Add an infant’s first weight, height or custom measurement and their growth history will appear here. Nothing is pre-filled."
            action={
              <Button onClick={() => openAddForm()} disabled={formOpen}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add the first measurement
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {groups.map((group) => (
            <Card key={group.key} className="p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-xs font-extrabold text-accent">
                  {initialsForName(group.infantName)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="break-words text-base leading-tight font-extrabold text-ink">
                      {group.infantName}
                    </h3>
                    <Badge tone="neutral" compact>
                      {pluralize(group.entries.length, 'entry', 'entries')}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    Latest measurement on{' '}
                    {formatIsoDate(group.latest.date, { day: 'numeric', month: 'long', year: 'numeric' })}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => openAddForm(group.infantName)}
                  disabled={formOpen}
                  aria-label={`Add a measurement for ${group.infantName}`}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add
                </Button>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <GrowthMetric field="weightKg" latest={group.latest} entries={group.entries} />
                <GrowthMetric field="heightCm" latest={group.latest} entries={group.entries} />
              </div>

              <details className="group/details mt-3 border-t border-line pt-2">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-lg text-[0.7rem] font-extrabold text-brand-strong select-none [&::-webkit-details-marker]:hidden">
                  <span>View details ({pluralize(group.entries.length, 'entry', 'entries')})</span>
                  <ChevronDown
                    className="h-3.5 w-3.5 transition-transform group-open/details:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <ul className="mt-1 divide-y divide-line">
                  {group.entries.map((entry) => (
                  <li key={entry.id} className="flex items-start justify-between gap-2 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="text-xs font-extrabold text-ink">{formatIsoDate(entry.date)}</p>
                        {entry.weightKg !== null && (
                          <Badge tone="brand" compact normalCase>
                            Weight {formatGrowthValue(entry.weightKg, 'kg')}
                          </Badge>
                        )}
                        {entry.heightCm !== null && (
                          <Badge tone="accent" compact normalCase>
                            Height {formatGrowthValue(entry.heightCm, 'cm')}
                          </Badge>
                        )}
                      </div>
                      {entry.customFields.length > 0 && (
                        <dl className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                          {entry.customFields.map((field) => (
                            <div key={field.label} className="min-w-0">
                              <dt className="inline font-bold text-muted">{field.label}: </dt>
                              <dd className="inline break-words text-ink-soft">{field.value}</dd>
                            </div>
                          ))}
                        </dl>
                      )}
                      {entry.notes && (
                        <p className="mt-1.5 break-words whitespace-pre-line text-xs leading-relaxed text-ink-soft">
                          {entry.notes}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => openEditForm(entry)}
                        aria-label={`Edit growth measurement from ${formatIsoDate(entry.date)}`}
                        title="Edit measurement"
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-3 hover:text-ink"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      {canDelete(entry) && (
                        <button
                          type="button"
                          onClick={() => {
                            setActionError(null);
                            setDeleteTarget(entry);
                          }}
                          aria-label={`Delete growth measurement from ${formatIsoDate(entry.date)}`}
                          title="Delete measurement"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-danger-soft hover:text-danger"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </li>
                  ))}
                </ul>
              </details>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete measurement from ${deleteTarget ? formatIsoDate(deleteTarget.date) : 'this date'}?`}
        description={
          deleteTarget
            ? `This growth entry for ${deleteTarget.infantName} will be removed for everyone in the family. This cannot be undone.`
            : ''
        }
        confirmLabel="Delete measurement"
        busy={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />
    </div>
  );
}
