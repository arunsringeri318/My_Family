import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Link2, Network, Plus, RefreshCw, Trash2, UsersRound } from 'lucide-react';
import {
  Alert,
  Badge,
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
  RELATIONSHIP_LABEL,
  buildGenerations,
  isDuplicateRelationship,
  relationshipSentence,
  wouldCreateParentCycle,
} from '@/lib/tree';
import { canManageAccess, type FamilyMember, type FamilyRelationship, type RelationshipType } from '@/types/domain';

const TYPE_HINT: Record<RelationshipType, string> = {
  parent: 'One person is a parent of the other.',
  spouse: 'Two people are married or partners.',
  sibling: 'Two people are brothers, sisters or siblings.',
};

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
  const generations = buildGenerations(members, relationships);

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
    if (type === 'parent' && wouldCreateParentCycle(relationships, fromMemberId, toMemberId)) {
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
    <div className="space-y-6">
      <PageHeader
        eyebrow="Connections"
        title="Family Tree"
        description="A living map of parents, children, spouses and siblings across every generation."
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
          <Card className="p-5 sm:p-6">
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand-strong">
                <Link2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="text-lg font-extrabold text-ink">Add a relationship</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  Connect two people in {family.name}. For a parent, choose who is the parent first.
                </p>
              </div>
            </div>

            {formError && (
              <Alert tone="error" className="mt-4">
                {formError}
              </Alert>
            )}

            <form onSubmit={handleAdd} className="mt-5 space-y-4" noValidate>
              <div className="grid gap-4 sm:grid-cols-3">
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
                <Field label="Relationship" htmlFor="rel-type" hint={TYPE_HINT[type]}>
                  <Select
                    id="rel-type"
                    value={type}
                    onChange={(event) => setType(event.target.value as RelationshipType)}
                  >
                    <option value="parent">Parent of</option>
                    <option value="spouse">Spouse of</option>
                    <option value="sibling">Sibling of</option>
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
                <Button type="submit" loading={saving}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add relationship
                </Button>
              </div>
            </form>
          </Card>

          <section aria-label="Family tree" className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-ink">Generations</h2>
                <p className="text-xs text-muted">
                  {pluralize(members.length, 'profile')} · {pluralize(relationships.length, 'relationship')} · parents place people in later generations.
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

            <div className="overflow-x-auto pb-2">
              <div className="flex min-w-max items-stretch gap-4">
                {generations.map((group) => (
                  <div key={group.depth} className="w-64 shrink-0 rounded-3xl border border-line bg-surface-2/50 p-3">
                    <div className="mb-3 flex items-center justify-between px-1">
                      <p className="text-[0.68rem] font-extrabold tracking-wide text-muted uppercase">{group.label}</p>
                      <Badge tone="neutral">{group.members.length}</Badge>
                    </div>
                    <div className="space-y-3">
                      {group.members.map((member) => (
                        <div
                          key={member.id}
                          className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 shadow-sm"
                        >
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-xs font-extrabold text-brand-strong">
                            {initialsForName(member.fullName)}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-extrabold text-ink">{member.fullName}</p>
                            <p className="truncate text-[0.7rem] text-muted">
                              {member.dateOfBirth ? formatIsoDate(member.dateOfBirth) : 'No birthday added'}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <Card className="p-5 sm:p-6">
            <h2 className="text-lg font-extrabold text-ink">Relationships</h2>
            {relationships.length === 0 ? (
              <div className="mt-4">
                <EmptyState
                  icon={Network}
                  title="No relationships yet"
                  description="Add a parent, spouse or sibling link above and it will appear here and in the generations view."
                />
              </div>
            ) : (
              <ul className="mt-4 divide-y divide-line">
                {relationships.map((relationship) => (
                  <li key={relationship.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                        <Network className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="break-words text-sm font-bold text-ink">
                          {relationshipSentence(relationship, nameOf)}
                        </p>
                        <p className="text-[0.7rem] font-semibold text-muted">{RELATIONSHIP_LABEL[relationship.type]}</p>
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
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-muted transition-colors hover:bg-danger-soft hover:text-danger"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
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
