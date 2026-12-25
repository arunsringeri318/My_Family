import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Download, Link2, Network, Plus, RefreshCw, Trash2, UsersRound } from 'lucide-react';
import {
  Alert,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  PageHeader,
  Select,
  Spinner,
} from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import {
  createFamilyRelationship,
  deleteFamilyRelationship,
  loadFamilyMembers,
  loadFamilyRelationships,
} from '@/lib/family-data';
import { getFirestoreErrorMessage } from '@/lib/errors';
import { formatIsoDate, initialsForName, pluralize } from '@/lib/format';
import {
  RELATIONSHIP_GROUPS,
  RELATIONSHIP_LABEL,
  buildTreeLayout,
  isDuplicateRelationship,
  relationshipSentence,
  wouldCreateParentCycle,
} from '@/lib/tree';
import { exportFamilyTreePng } from '@/lib/tree-export';
import { canManageAccess, type FamilyMember, type FamilyRelationship, type RelationshipType } from '@/types/domain';

export function TreePage() {
  const { user, membership } = useAuth();
  const family = membership?.family;
  const manager = canManageAccess(membership?.role);

  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [relationships, setRelationships] = useState<FamilyRelationship[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [fromMemberId, setFromMemberId] = useState('');
  const [toMemberId, setToMemberId] = useState('');
  const [type, setType] = useState<RelationshipType>('parent');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FamilyRelationship | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [exporting, setExporting] = useState(false);

  const loadData = useCallback(
    async (showSpinner: boolean) => {
      if (!family) return;
      if (showSpinner) setLoading(true);
      setLoadError(null);
      try {
        const [loadedMembers, loadedRelationships] = await Promise.all([
          loadFamilyMembers(family.id),
          loadFamilyRelationships(family.id),
        ]);
        setMembers(loadedMembers);
        setRelationships(loadedRelationships);
      } catch (error) {
        console.error('[tree] load failed', error);
        setLoadError(getFirestoreErrorMessage(error, 'We could not load the family tree right now. Please try again.'));
      } finally {
        if (showSpinner) setLoading(false);
      }
    },
    [family],
  );

  useEffect(() => {
    // Fetching profiles and relationships from Firestore when the family changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadData(true);
  }, [family, reloadToken, loadData]);

  if (!user || !membership || !family) return null;

  const nameOf = (memberId: string) => members.find((member) => member.id === memberId)?.fullName ?? 'Unknown person';
  const layout = buildTreeLayout(members, relationships);
  const memberById = new Map(members.map((member) => [member.id, member]));

  const canDelete = (relationship: FamilyRelationship) => manager || relationship.createdBy === user.uid;

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setFormError(null);
    setMessage(null);
    setActionError(null);

    const candidate = { fromMemberId, toMemberId, type };
    if (!fromMemberId || !toMemberId) {
      setFormError('Choose two family members.');
      return;
    }
    if (fromMemberId === toMemberId) {
      setFormError('Choose two different people.');
      return;
    }
    if (isDuplicateRelationship(relationships, candidate)) {
      setFormError('That relationship is already recorded.');
      return;
    }
    if (wouldCreateParentCycle(relationships, fromMemberId, toMemberId, type)) {
      setFormError('That would create a loop in the family tree. Check the parent directions.');
      return;
    }

    setSaving(true);
    try {
      await createFamilyRelationship(family!.id, candidate);
      setFromMemberId('');
      setToMemberId('');
      setMessage('Relationship added.');
      await loadData(false);
    } catch (error) {
      setFormError(getFirestoreErrorMessage(error, 'We could not save that relationship. Please try again.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleExport() {
    if (exporting) return;
    setActionError(null);
    setMessage(null);
    setExporting(true);
    try {
      await exportFamilyTreePng({ familyName: family!.name, members, layout });
      setMessage('Family tree image downloaded.');
    } catch (error) {
      console.error('[tree] export failed', error);
      setActionError(
        error instanceof Error && error.message
          ? error.message
          : 'We could not export the family tree image. Please try again.',
      );
    } finally {
      setExporting(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setActionError(null);
    try {
      await deleteFamilyRelationship(family!.id, deleteTarget.id);
      setDeleteTarget(null);
      setMessage('Relationship removed.');
      await loadData(false);
    } catch (error) {
      setActionError(getFirestoreErrorMessage(error, 'We could not delete that relationship. Please try again.'));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Connections"
        title="Family Tree"
        description="A living family tree of parents, children, spouses, in-laws and extended relatives across every generation."
        actions={
          <Link
            to="/family"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-line-strong bg-surface px-4 text-sm font-bold text-ink hover:bg-surface-2"
          >
            <UsersRound className="h-4 w-4" aria-hidden="true" />
            Family profiles
          </Link>
        }
      />

      {message && <Alert tone="success">{message}</Alert>}
      {actionError && <Alert tone="error">{actionError}</Alert>}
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
          Loading your family tree…
        </Card>
      ) : members.length < 2 ? (
        <Card>
          <EmptyState
            icon={Network}
            title="Add at least two family profiles first"
            description="Relationships connect two people, so add your family profiles before drawing the tree. Nothing is pre-filled."
            action={
              <Link
                to="/family"
                className="inline-flex min-h-11 items-center justify-center rounded-2xl bg-brand-gradient px-4 text-sm font-extrabold text-white shadow-sm"
              >
                Go to Family
              </Link>
            }
          />
        </Card>
      ) : (
        <>
          <Card className="p-3.5 sm:p-4">
            <div className="flex items-start gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-strong">
                <Link2 className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-extrabold text-ink">Add a relationship</h2>
                <p className="mt-0.5 text-xs leading-snug text-muted">
                  Connect two people in {family.name}. For example “Asha — Daughter of — Ravi” means Asha is Ravi’s daughter; the tree places her in the next generation.
                </p>
              </div>
            </div>

            {formError && (
              <Alert tone="error" className="mt-3">
                {formError}
              </Alert>
            )}

            <form onSubmit={handleAdd} className="mt-3 space-y-3" noValidate>
              <div className="grid gap-2.5 sm:grid-cols-3">
                <Field label="Person" htmlFor="rel-from">
                  <Select id="rel-from" value={fromMemberId} onChange={(event) => setFromMemberId(event.target.value)}>
                    <option value="">Choose a person</option>
                    {members.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.fullName}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field
                  label="Relationship"
                  htmlFor="rel-type"
                  hint="Read it as: first person is the … of the other person."
                >
                  <Select
                    id="rel-type"
                    value={type}
                    onChange={(event) => setType(event.target.value as RelationshipType)}
                  >
                    {RELATIONSHIP_GROUPS.map((group) => (
                      <optgroup key={group.label} label={group.label}>
                        {group.options.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </Select>
                </Field>
                <Field label="Other person" htmlFor="rel-to">
                  <Select id="rel-to" value={toMemberId} onChange={(event) => setToMemberId(event.target.value)}>
                    <option value="">Choose a person</option>
                    {members.map((member) => (
                      <option key={member.id} value={member.id} disabled={member.id === fromMemberId}>
                        {member.fullName}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <div className="flex justify-end">
                <Button type="submit" size="sm" loading={saving} className="min-h-10">
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add relationship
                </Button>
              </div>
            </form>
          </Card>

          <section aria-label="Family tree" className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-ink">Family tree</h2>
                <p className="text-xs text-muted">
                  {pluralize(members.length, 'profile')} · {pluralize(relationships.length, 'relationship')} · older
                  generations appear above; select a tile to open that person’s profile.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleExport()}
                  loading={exporting}
                  disabled={loading || layout.nodes.length === 0}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Export PNG
                </Button>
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

            <Card className="overflow-hidden p-3 sm:p-4">
              <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 px-1 text-[0.68rem] font-bold text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-5 rounded-full bg-brand/60" aria-hidden="true" />
                  Parent / child
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-5 rounded-full bg-accent/70" aria-hidden="true" />
                  Spouse
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-5 rounded-full border-t-2 border-dashed border-brand/60" aria-hidden="true" />
                  Grandparent
                </span>
                <span className="ml-auto hidden sm:inline">Scroll sideways to see every branch →</span>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-line bg-surface-2/40">
                <div
                  className="relative mx-auto"
                  style={{ width: layout.width, height: layout.height }}
                >
                  <svg
                    className="pointer-events-none absolute inset-0"
                    width={layout.width}
                    height={layout.height}
                    viewBox={`0 0 ${layout.width} ${layout.height}`}
                    aria-hidden="true"
                  >
                    {layout.links.map((link) => {
                      if (link.kind === 'spouse') {
                        const midX = (link.x1 + link.x2) / 2;
                        const midY = (link.y1 + link.y2) / 2;
                        return (
                          <g key={`spouse-${link.fromMemberId}-${link.toMemberId}`}>
                            <line
                              x1={link.x1}
                              y1={link.y1}
                              x2={link.x2}
                              y2={link.y2}
                              stroke="var(--accent)"
                              strokeOpacity={0.7}
                              strokeWidth={2.5}
                            />
                            <circle cx={midX} cy={midY} r={3.5} fill="var(--accent)" />
                          </g>
                        );
                      }
                      const midY = (link.y1 + link.y2) / 2;
                      return (
                        <path
                          key={`${link.kind}-${link.fromMemberId}-${link.toMemberId}`}
                          d={`M ${link.x1} ${link.y1} C ${link.x1} ${midY}, ${link.x2} ${midY}, ${link.x2} ${link.y2}`}
                          fill="none"
                          stroke="var(--brand)"
                          strokeOpacity={0.55}
                          strokeWidth={2}
                          strokeLinecap="round"
                          strokeDasharray={link.kind === 'grandparent' ? '5 6' : undefined}
                        />
                      );
                    })}
                  </svg>

                  {layout.nodes.map((node) => {
                    const member = memberById.get(node.memberId);
                    if (!member) return null;
                    const tone = node.depth % 3;
                    const avatarTone = [
                      'bg-brand-soft text-brand-strong',
                      'bg-accent-soft text-accent',
                      'bg-success-soft text-success',
                    ][tone];
                    const detail = member.nakshatra
                      ? member.nakshatra
                      : member.dateOfBirth
                        ? formatIsoDate(member.dateOfBirth, { day: 'numeric', month: 'short', year: 'numeric' })
                        : 'Family member';
                    return (
                      <Link
                        key={member.id}
                        to={`/family?edit=${encodeURIComponent(member.id)}`}
                        aria-label={`Open ${member.fullName} profile`}
                        className="group absolute flex items-center gap-2.5 rounded-2xl border border-line bg-surface p-2.5 shadow-sm transition hover:-translate-y-0.5 hover:border-brand/50 hover:shadow-md focus-visible:ring-2 focus-visible:ring-brand/40"
                        style={{
                          left: node.x,
                          top: node.y,
                          width: layout.nodeWidth,
                          height: layout.nodeHeight,
                        }}
                        title={`Open ${member.fullName}${member.nakshatra ? ` · ${member.nakshatra}` : ''}`}
                      >
                        {member.photoDataUrl ? (
                          <img
                            src={member.photoDataUrl}
                            alt=""
                            className="h-10 w-10 shrink-0 rounded-xl border border-line object-cover"
                          />
                        ) : (
                          <div
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold ${avatarTone}`}
                          >
                            {initialsForName(member.fullName)}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-xs leading-tight font-extrabold text-ink group-hover:text-brand-strong">
                            {member.fullName}
                          </p>
                          <p className="mt-1 truncate text-[0.65rem] font-semibold text-muted">{detail}</p>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>

              {!layout.connected && (
                <p className="mt-3 rounded-xl bg-surface-2 px-3 py-2 text-xs leading-relaxed text-muted">
                  These profiles are not connected yet. Add a relationship above and the tree will draw the branches
                  between generations.
                </p>
              )}
            </Card>
          </section>

          <Card className="p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-ink">Relationships</h2>
              {relationships.length > 0 && (
                <span className="rounded-full bg-surface-3 px-2 py-0.5 text-[0.65rem] font-extrabold text-muted">
                  {pluralize(relationships.length, 'link')}
                </span>
              )}
            </div>
            {relationships.length === 0 ? (
              <EmptyState
                icon={Network}
                title="No relationships yet"
                description="Add a parent, child, spouse or in-law link above and it will appear here and in the family tree."
                compact
              />
            ) : (
              <ul className="mt-2 divide-y divide-line">
                {relationships.map((relationship) => (
                  <li key={relationship.id} className="flex items-center justify-between gap-2.5 py-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                        <Network className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="break-words text-xs leading-snug font-bold text-ink">
                          {relationshipSentence(relationship, nameOf)}
                        </p>
                        <p className="text-[0.65rem] leading-snug font-semibold text-muted">
                          {RELATIONSHIP_LABEL[relationship.type]}
                        </p>
                      </div>
                    </div>
                    {canDelete(relationship) && (
                      <button
                        type="button"
                        onClick={() => {
                          setActionError(null);
                          setDeleteTarget(relationship);
                        }}
                        aria-label={`Delete relationship: ${relationshipSentence(relationship, nameOf)}`}
                        title="Delete relationship"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-danger-soft hover:text-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete this relationship?"
        description={
          deleteTarget
            ? `“${relationshipSentence(deleteTarget, nameOf)}” will be removed. The profiles themselves are not deleted.`
            : ''
        }
        confirmLabel="Delete relationship"
        busy={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />
    </div>
  );
}
