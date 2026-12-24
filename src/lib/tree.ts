import type { FamilyMember, FamilyRelationship, RelationshipType } from '@/types/domain';

export const RELATIONSHIP_LABEL: Record<RelationshipType, string> = {
  parent: 'Parent of',
  spouse: 'Spouse of',
  sibling: 'Sibling of',
};

/** Sentence describing a stored relationship from -> to. */
export function relationshipSentence(
  relationship: Pick<FamilyRelationship, 'fromMemberId' | 'toMemberId' | 'type'>,
  nameOf: (memberId: string) => string,
): string {
  const from = nameOf(relationship.fromMemberId);
  const to = nameOf(relationship.toMemberId);
  switch (relationship.type) {
    case 'parent':
      return `${from} is a parent of ${to}`;
    case 'spouse':
      return `${from} and ${to} are spouses`;
    case 'sibling':
      return `${from} and ${to} are siblings`;
  }
}

/**
 * Returns true if adding "from is a parent of to" would create a loop, i.e.
 * the proposed child is already an ancestor of the proposed parent.
 */
export function wouldCreateParentCycle(
  relationships: readonly FamilyRelationship[],
  fromMemberId: string,
  toMemberId: string,
): boolean {
  const childrenByParent = new Map<string, string[]>();
  for (const relationship of relationships) {
    if (relationship.type !== 'parent') continue;
    const children = childrenByParent.get(relationship.fromMemberId) ?? [];
    children.push(relationship.toMemberId);
    childrenByParent.set(relationship.fromMemberId, children);
  }
  const stack = [toMemberId];
  const seen = new Set<string>();
  while (stack.length > 0) {
    const current = stack.pop() as string;
    if (current === fromMemberId) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    for (const child of childrenByParent.get(current) ?? []) stack.push(child);
  }
  return false;
}

export function isDuplicateRelationship(
  relationships: readonly FamilyRelationship[],
  candidate: { fromMemberId: string; toMemberId: string; type: RelationshipType },
): boolean {
  return relationships.some((existing) => {
    if (existing.type !== candidate.type) return false;
    if (candidate.type === 'parent') {
      return existing.fromMemberId === candidate.fromMemberId && existing.toMemberId === candidate.toMemberId;
    }
    const sameDirection =
      existing.fromMemberId === candidate.fromMemberId && existing.toMemberId === candidate.toMemberId;
    const reverseDirection =
      existing.fromMemberId === candidate.toMemberId && existing.toMemberId === candidate.fromMemberId;
    return sameDirection || reverseDirection;
  });
}

export interface GenerationGroup {
  depth: number;
  label: string;
  members: FamilyMember[];
}

/**
 * Places profiles into generations using parent links only. Spouses and
 * siblings are not used to shift generations. Cycles are capped safely.
 */
export function buildGenerations(
  members: readonly FamilyMember[],
  relationships: readonly FamilyRelationship[],
): GenerationGroup[] {
  const byId = new Map(members.map((member) => [member.id, member]));
  const depth = new Map<string, number>();
  for (const member of members) depth.set(member.id, 0);

  const parentLinks = relationships.filter(
    (relationship) =>
      relationship.type === 'parent' && byId.has(relationship.fromMemberId) && byId.has(relationship.toMemberId),
  );
  // Spouses and siblings share a generation unless parent links place one lower.
  const sameGenerationLinks = relationships.filter(
    (relationship) =>
      relationship.type !== 'parent' && byId.has(relationship.fromMemberId) && byId.has(relationship.toMemberId),
  );

  for (let pass = 0; pass < members.length; pass += 1) {
    let changed = false;
    for (const link of parentLinks) {
      const parentDepth = depth.get(link.fromMemberId) ?? 0;
      const childDepth = depth.get(link.toMemberId) ?? 0;
      const next = Math.min(parentDepth + 1, members.length);
      if (next > childDepth) {
        depth.set(link.toMemberId, next);
        changed = true;
      }
    }
    for (const link of sameGenerationLinks) {
      const fromDepth = depth.get(link.fromMemberId) ?? 0;
      const toDepth = depth.get(link.toMemberId) ?? 0;
      const shared = Math.min(Math.max(fromDepth, toDepth), members.length);
      if (shared > fromDepth) {
        depth.set(link.fromMemberId, shared);
        changed = true;
      }
      if (shared > toDepth) {
        depth.set(link.toMemberId, shared);
        changed = true;
      }
    }
    if (!changed) break;
  }

  const groups = new Map<number, FamilyMember[]>();
  for (const member of members) {
    const memberDepth = depth.get(member.id) ?? 0;
    const list = groups.get(memberDepth) ?? [];
    list.push(member);
    groups.set(memberDepth, list);
  }

  return [...groups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([memberDepth, list]) => ({
      depth: memberDepth,
      label: memberDepth === 0 ? 'Oldest generation' : memberDepth === 1 ? 'Next generation' : `Generation ${memberDepth + 1}`,
      members: [...list].sort((a, b) => a.fullName.localeCompare(b.fullName)),
    }));
}
