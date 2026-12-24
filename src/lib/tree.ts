import type { FamilyMember, FamilyRelationship, RelationshipType } from '@/types/domain';

export interface RelationshipOption {
  value: RelationshipType;
  label: string;
}

export interface RelationshipGroup {
  label: string;
  options: RelationshipOption[];
}

export const RELATIONSHIP_GROUPS: RelationshipGroup[] = [
  {
    label: 'Parents & children',
    options: [
      { value: 'parent', label: 'Parent of' },
      { value: 'father', label: 'Father of' },
      { value: 'mother', label: 'Mother of' },
      { value: 'son', label: 'Son of' },
      { value: 'daughter', label: 'Daughter of' },
    ],
  },
  {
    label: 'Spouse & in-laws',
    options: [
      { value: 'spouse', label: 'Spouse of' },
      { value: 'husband', label: 'Husband of' },
      { value: 'wife', label: 'Wife of' },
      { value: 'son_in_law', label: 'Son-in-law of' },
      { value: 'daughter_in_law', label: 'Daughter-in-law of' },
      { value: 'father_in_law', label: 'Father-in-law of' },
      { value: 'mother_in_law', label: 'Mother-in-law of' },
      { value: 'brother_in_law', label: 'Brother-in-law of' },
      { value: 'sister_in_law', label: 'Sister-in-law of' },
    ],
  },
  {
    label: 'Siblings & cousins',
    options: [
      { value: 'sibling', label: 'Sibling of' },
      { value: 'brother', label: 'Brother of' },
      { value: 'sister', label: 'Sister of' },
      { value: 'cousin', label: 'Cousin of' },
    ],
  },
  {
    label: 'Grandparents & grandchildren',
    options: [
      { value: 'grandparent', label: 'Grandparent of' },
      { value: 'grandfather', label: 'Grandfather of' },
      { value: 'grandmother', label: 'Grandmother of' },
      { value: 'grandson', label: 'Grandson of' },
      { value: 'granddaughter', label: 'Granddaughter of' },
    ],
  },
  {
    label: 'Uncles, aunts, nephews & nieces',
    options: [
      { value: 'uncle', label: 'Uncle of' },
      { value: 'aunt', label: 'Aunt of' },
      { value: 'nephew', label: 'Nephew of' },
      { value: 'niece', label: 'Niece of' },
    ],
  },
];

export const RELATIONSHIP_LABEL = Object.fromEntries(
  RELATIONSHIP_GROUPS.flatMap((group) => group.options.map((option) => [option.value, option.label])),
) as Record<RelationshipType, string>;

const RELATIONSHIP_WORD: Record<RelationshipType, string> = {
  parent: 'parent',
  father: 'father',
  mother: 'mother',
  son: 'son',
  daughter: 'daughter',
  spouse: 'spouse',
  husband: 'husband',
  wife: 'wife',
  sibling: 'sibling',
  brother: 'brother',
  sister: 'sister',
  son_in_law: 'son-in-law',
  daughter_in_law: 'daughter-in-law',
  father_in_law: 'father-in-law',
  mother_in_law: 'mother-in-law',
  brother_in_law: 'brother-in-law',
  sister_in_law: 'sister-in-law',
  grandparent: 'grandparent',
  grandfather: 'grandfather',
  grandmother: 'grandmother',
  grandson: 'grandson',
  granddaughter: 'granddaughter',
  uncle: 'uncle',
  aunt: 'aunt',
  nephew: 'nephew',
  niece: 'niece',
  cousin: 'cousin',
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
    case 'husband':
      return `${from} is the husband of ${to}`;
    case 'wife':
      return `${from} is the wife of ${to}`;
    default:
      return `${from} is the ${RELATIONSHIP_WORD[relationship.type]} of ${to}`;
  }
}

interface GenerationEdge {
  ancestor: string;
  descendant: string;
  steps: number;
}

/**
 * Generation-shifting meaning of a relationship, if any. Returns ancestor ->
 * descendant links with a number of generation steps (1 for parents, children,
 * uncles, in-laws; 2 for grandparents and grandchildren).
 */
function generationEdge(
  fromMemberId: string,
  toMemberId: string,
  type: RelationshipType,
): GenerationEdge | null {
  switch (type) {
    case 'parent':
    case 'father':
    case 'mother':
      return { ancestor: fromMemberId, descendant: toMemberId, steps: 1 };
    case 'son':
    case 'daughter':
      return { ancestor: toMemberId, descendant: fromMemberId, steps: 1 };
    case 'grandparent':
    case 'grandfather':
    case 'grandmother':
      return { ancestor: fromMemberId, descendant: toMemberId, steps: 2 };
    case 'grandson':
    case 'granddaughter':
      return { ancestor: toMemberId, descendant: fromMemberId, steps: 2 };
    case 'son_in_law':
    case 'daughter_in_law':
      return { ancestor: toMemberId, descendant: fromMemberId, steps: 1 };
    case 'father_in_law':
    case 'mother_in_law':
    case 'uncle':
    case 'aunt':
      return { ancestor: fromMemberId, descendant: toMemberId, steps: 1 };
    case 'nephew':
    case 'niece':
      return { ancestor: toMemberId, descendant: fromMemberId, steps: 1 };
    default:
      return null;
  }
}

/**
 * Returns true if adding the proposed relationship would create a loop in the
 * generation graph (for example a person becoming their own ancestor).
 * Same-generation links (spouse, sibling, cousin, in-law siblings) return false.
 */
export function wouldCreateParentCycle(
  relationships: readonly FamilyRelationship[],
  fromMemberId: string,
  toMemberId: string,
  type: RelationshipType = 'parent',
): boolean {
  const candidate = generationEdge(fromMemberId, toMemberId, type);
  if (!candidate) return false;
  if (candidate.ancestor === candidate.descendant) return true;

  const childrenByAncestor = new Map<string, string[]>();
  for (const relationship of relationships) {
    const edge = generationEdge(relationship.fromMemberId, relationship.toMemberId, relationship.type);
    if (!edge) continue;
    const children = childrenByAncestor.get(edge.ancestor) ?? [];
    children.push(edge.descendant);
    childrenByAncestor.set(edge.ancestor, children);
  }

  const stack = [candidate.descendant];
  const seen = new Set<string>();
  while (stack.length > 0) {
    const current = stack.pop() as string;
    if (current === candidate.ancestor) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    for (const child of childrenByAncestor.get(current) ?? []) stack.push(child);
  }
  return false;
}

interface CanonicalLink {
  kind: string;
  left: string;
  right: string;
  symmetric: boolean;
}

function canonicalLink(
  fromMemberId: string,
  toMemberId: string,
  type: RelationshipType,
): CanonicalLink {
  const edge = generationEdge(fromMemberId, toMemberId, type);
  if (edge) {
    let kind = 'ancestor';
    if (type === 'grandparent' || type === 'grandfather' || type === 'grandmother' || type === 'grandson' || type === 'granddaughter') {
      kind = 'grandparent';
    } else if (type === 'son_in_law' || type === 'daughter_in_law') {
      kind = 'child_in_law';
    } else if (type === 'father_in_law' || type === 'mother_in_law') {
      kind = 'parent_in_law';
    } else if (type === 'uncle' || type === 'aunt' || type === 'nephew' || type === 'niece') {
      kind = 'uncle';
    }
    return { kind, left: edge.ancestor, right: edge.descendant, symmetric: false };
  }

  const left = fromMemberId < toMemberId ? fromMemberId : toMemberId;
  const right = fromMemberId < toMemberId ? toMemberId : fromMemberId;
  if (type === 'cousin') return { kind: 'cousin', left, right, symmetric: true };
  if (type === 'brother_in_law' || type === 'sister_in_law') {
    return { kind: 'in_law_sibling', left, right, symmetric: true };
  }
  if (type === 'sibling' || type === 'brother' || type === 'sister') {
    return { kind: 'sibling', left, right, symmetric: true };
  }
  return { kind: 'spouse', left, right, symmetric: true };
}

export function isDuplicateRelationship(
  relationships: readonly FamilyRelationship[],
  candidate: { fromMemberId: string; toMemberId: string; type: RelationshipType },
): boolean {
  const candidateKey = canonicalLink(candidate.fromMemberId, candidate.toMemberId, candidate.type);
  return relationships.some((existing) => {
    const existingKey = canonicalLink(existing.fromMemberId, existing.toMemberId, existing.type);
    if (existingKey.kind !== candidateKey.kind) return false;
    if (candidateKey.symmetric) {
      return existingKey.left === candidateKey.left && existingKey.right === candidateKey.right;
    }
    return existingKey.left === candidateKey.left && existingKey.right === candidateKey.right;
  });
}

export interface GenerationGroup {
  depth: number;
  label: string;
  members: FamilyMember[];
}

function generationLabel(depth: number): string {
  if (depth === 0) return 'Oldest generation';
  if (depth === 1) return 'Next generation';
  return `Generation ${depth + 1}`;
}

/**
 * Assigns each profile a generation depth using parent/child, grandparent and
 * generation-shifting in-law links. Spouses, siblings, cousins and in-law
 * siblings are kept in the same generation. Cycles are capped safely.
 */
export function computeDepths(
  members: readonly FamilyMember[],
  relationships: readonly FamilyRelationship[],
): Map<string, number> {
  const byId = new Map(members.map((member) => [member.id, member]));
  const depth = new Map<string, number>();
  for (const member of members) depth.set(member.id, 0);
  const maxDepth = Math.max(0, members.length - 1);

  const ancestorLinks: GenerationEdge[] = [];
  const sameGenerationLinks: Array<{ fromMemberId: string; toMemberId: string }> = [];
  for (const relationship of relationships) {
    if (!byId.has(relationship.fromMemberId) || !byId.has(relationship.toMemberId)) continue;
    const edge = generationEdge(relationship.fromMemberId, relationship.toMemberId, relationship.type);
    if (edge) {
      ancestorLinks.push(edge);
    } else {
      sameGenerationLinks.push({
        fromMemberId: relationship.fromMemberId,
        toMemberId: relationship.toMemberId,
      });
    }
  }

  for (let pass = 0; pass < members.length; pass += 1) {
    let changed = false;
    for (const link of ancestorLinks) {
      const ancestorDepth = depth.get(link.ancestor) ?? 0;
      const descendantDepth = depth.get(link.descendant) ?? 0;
      const next = Math.min(ancestorDepth + link.steps, maxDepth);
      if (next > descendantDepth) {
        depth.set(link.descendant, next);
        changed = true;
      }
    }
    for (const link of sameGenerationLinks) {
      const fromDepth = depth.get(link.fromMemberId) ?? 0;
      const toDepth = depth.get(link.toMemberId) ?? 0;
      const shared = Math.min(Math.max(fromDepth, toDepth), maxDepth);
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

  return depth;
}

/**
 * Places profiles into generations using parent/child, grandparent and
 * generation-shifting in-law links. Spouses, siblings, cousins and
 * in-law siblings share a generation.
 */
export function buildGenerations(
  members: readonly FamilyMember[],
  relationships: readonly FamilyRelationship[],
): GenerationGroup[] {
  const depth = computeDepths(members, relationships);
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
      label: generationLabel(memberDepth),
      members: [...list].sort((a, b) => a.fullName.localeCompare(b.fullName)),
    }));
}

export const TREE_NODE_WIDTH = 176;
export const TREE_NODE_HEIGHT = 86;
export const TREE_SPOUSE_GAP = 18;
export const TREE_UNIT_GAP = 36;
export const TREE_ROW_GAP = 74;
export const TREE_PADDING = 20;

export interface TreeLayoutNode {
  memberId: string;
  depth: number;
  x: number;
  y: number;
}

export type TreeLayoutLinkKind = 'ancestor' | 'grandparent' | 'spouse';

export interface TreeLayoutLink {
  kind: TreeLayoutLinkKind;
  fromMemberId: string;
  toMemberId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface TreeLayout {
  width: number;
  height: number;
  nodeWidth: number;
  nodeHeight: number;
  nodes: TreeLayoutNode[];
  links: TreeLayoutLink[];
  levels: GenerationGroup[];
  connected: boolean;
}

const SPOUSE_TYPES: readonly RelationshipType[] = ['spouse', 'husband', 'wife'];

/**
 * Builds a top-down visual layout: ancestors sit above descendants, spouses
 * sit side by side, and units are ordered so children stay close to parents.
 * Positions are returned in pixels for a fixed-size canvas that can scroll
 * horizontally on narrow screens.
 */
export function buildTreeLayout(
  members: readonly FamilyMember[],
  relationships: readonly FamilyRelationship[],
): TreeLayout {
  const connected = relationships.some(
    (relationship) =>
      members.some((member) => member.id === relationship.fromMemberId) &&
      members.some((member) => member.id === relationship.toMemberId),
  );
  if (members.length === 0) {
    return {
      width: 0,
      height: 0,
      nodeWidth: TREE_NODE_WIDTH,
      nodeHeight: TREE_NODE_HEIGHT,
      nodes: [],
      links: [],
      levels: [],
      connected: false,
    };
  }

  const depth = computeDepths(members, relationships);
  const maxDepth = Math.max(...members.map((member) => depth.get(member.id) ?? 0));

  // Group spouses/partners into side-by-side units.
  const byId = new Map(members.map((member) => [member.id, member]));
  const spouseNeighbours = new Map<string, string[]>();
  for (const relationship of relationships) {
    if (!SPOUSE_TYPES.includes(relationship.type)) continue;
    if (!byId.has(relationship.fromMemberId) || !byId.has(relationship.toMemberId)) continue;
    const a = relationship.fromMemberId;
    const b = relationship.toMemberId;
    spouseNeighbours.set(a, [...(spouseNeighbours.get(a) ?? []), b]);
    spouseNeighbours.set(b, [...(spouseNeighbours.get(b) ?? []), a]);
  }

  const unitOfMember = new Map<string, number>();
  const units: FamilyMember[][] = [];
  for (const member of members) {
    if (unitOfMember.has(member.id)) continue;
    const unitIndex = units.length;
    const group: FamilyMember[] = [];
    const queue = [member.id];
    while (queue.length > 0) {
      const current = queue.shift() as string;
      if (unitOfMember.has(current)) continue;
      const currentMember = byId.get(current);
      if (!currentMember) continue;
      unitOfMember.set(current, unitIndex);
      group.push(currentMember);
      for (const neighbour of spouseNeighbours.get(current) ?? []) {
        if (!unitOfMember.has(neighbour)) queue.push(neighbour);
      }
    }
    group.sort((a, b) => a.fullName.localeCompare(b.fullName));
    units.push(group);
  }

  const unitDepth = units.map((unit) => Math.max(...unit.map((member) => depth.get(member.id) ?? 0)));
  const unitName = units.map((unit) => unit.map((member) => member.fullName).join(' '));

  const parentUnitsOf = units.map(() => new Set<number>());
  const childUnitsOf = units.map(() => new Set<number>());
  for (const relationship of relationships) {
    if (!byId.has(relationship.fromMemberId) || !byId.has(relationship.toMemberId)) continue;
    const edge = generationEdge(relationship.fromMemberId, relationship.toMemberId, relationship.type);
    if (!edge) continue;
    const ancestorUnit = unitOfMember.get(edge.ancestor);
    const descendantUnit = unitOfMember.get(edge.descendant);
    if (ancestorUnit === undefined || descendantUnit === undefined || ancestorUnit === descendantUnit) continue;
    childUnitsOf[ancestorUnit]?.add(descendantUnit);
    parentUnitsOf[descendantUnit]?.add(ancestorUnit);
  }

  const rows: number[][] = Array.from({ length: maxDepth + 1 }, () => []);
  units.forEach((_, unitIndex) => {
    rows[unitDepth[unitIndex] ?? 0]?.push(unitIndex);
  });
  for (const row of rows) row.sort((a, b) => unitName[a]!.localeCompare(unitName[b]!));

  const orderIndex = new Map<number, number>();
  const refreshOrder = (row: number[]) => {
    row.forEach((unitIndex, index) => orderIndex.set(unitIndex, index));
  };
  rows.forEach(refreshOrder);

  // Barycenter sweeps: keep children under their parents and parents above
  // their children, which keeps branches from crossing unnecessarily.
  for (let pass = 0; pass < 3; pass += 1) {
    for (let d = 1; d <= maxDepth; d += 1) {
      const row = rows[d]!;
      const current = new Map(row.map((unitIndex, index) => [unitIndex, index]));
      const barycenter = new Map<number, number>();
      for (const unitIndex of row) {
        const parents = [...(parentUnitsOf[unitIndex] ?? [])].filter(
          (parent) => (unitDepth[parent] ?? 0) < d && orderIndex.has(parent),
        );
        const average =
          parents.length > 0
            ? parents.reduce((sum, parent) => sum + (orderIndex.get(parent) ?? 0), 0) / parents.length
            : (current.get(unitIndex) ?? 0);
        barycenter.set(unitIndex, average);
      }
      row.sort(
        (a, b) =>
          (barycenter.get(a) ?? 0) - (barycenter.get(b) ?? 0) || (current.get(a) ?? 0) - (current.get(b) ?? 0),
      );
      refreshOrder(row);
    }
    for (let d = maxDepth - 1; d >= 0; d -= 1) {
      const row = rows[d]!;
      const current = new Map(row.map((unitIndex, index) => [unitIndex, index]));
      const barycenter = new Map<number, number>();
      for (const unitIndex of row) {
        const children = [...(childUnitsOf[unitIndex] ?? [])].filter(
          (child) => (unitDepth[child] ?? 0) > d && orderIndex.has(child),
        );
        const average =
          children.length > 0
            ? children.reduce((sum, child) => sum + (orderIndex.get(child) ?? 0), 0) / children.length
            : (current.get(unitIndex) ?? 0);
        barycenter.set(unitIndex, average);
      }
      row.sort(
        (a, b) =>
          (barycenter.get(a) ?? 0) - (barycenter.get(b) ?? 0) || (current.get(a) ?? 0) - (current.get(b) ?? 0),
      );
      refreshOrder(row);
    }
  }

  const unitWidth = units.map(
    (unit) => unit.length * TREE_NODE_WIDTH + (unit.length - 1) * TREE_SPOUSE_GAP,
  );
  const rowWidths = rows.map((row) =>
    row.reduce(
      (sum, unitIndex, index) => sum + unitWidth[unitIndex]! + (index > 0 ? TREE_UNIT_GAP : 0),
      0,
    ),
  );
  const maxRowWidth = Math.max(...rowWidths, TREE_NODE_WIDTH);

  const nodes: TreeLayoutNode[] = [];
  rows.forEach((row, d) => {
    const offset = TREE_PADDING + (maxRowWidth - (rowWidths[d] ?? 0)) / 2;
    let cursor = offset;
    const y = TREE_PADDING + d * (TREE_NODE_HEIGHT + TREE_ROW_GAP);
    for (const unitIndex of row) {
      const unit = units[unitIndex]!;
      unit.forEach((member, memberIndex) => {
        nodes.push({
          memberId: member.id,
          depth: d,
          x: cursor,
          y,
        });
        cursor += TREE_NODE_WIDTH + (memberIndex < unit.length - 1 ? TREE_SPOUSE_GAP : 0);
      });
      cursor += TREE_UNIT_GAP;
    }
  });

  const nodeById = new Map(nodes.map((node) => [node.memberId, node]));
  const links: TreeLayoutLink[] = [];

  // Ancestor links (deduplicated per pair; the shortest step count wins).
  const ancestorPairs = new Map<string, { fromMemberId: string; toMemberId: string; steps: number }>();
  for (const relationship of relationships) {
    if (!byId.has(relationship.fromMemberId) || !byId.has(relationship.toMemberId)) continue;
    const edge = generationEdge(relationship.fromMemberId, relationship.toMemberId, relationship.type);
    if (!edge || edge.ancestor === edge.descendant) continue;
    if (!nodeById.has(edge.ancestor) || !nodeById.has(edge.descendant)) continue;
    const key = `${edge.ancestor}|${edge.descendant}`;
    const existing = ancestorPairs.get(key);
    if (!existing || edge.steps < existing.steps) {
      ancestorPairs.set(key, {
        fromMemberId: edge.ancestor,
        toMemberId: edge.descendant,
        steps: edge.steps,
      });
    }
  }
  for (const pair of ancestorPairs.values()) {
    const from = nodeById.get(pair.fromMemberId)!;
    const to = nodeById.get(pair.toMemberId)!;
    if (to.y <= from.y) continue;
    links.push({
      kind: pair.steps > 1 ? 'grandparent' : 'ancestor',
      fromMemberId: pair.fromMemberId,
      toMemberId: pair.toMemberId,
      x1: from.x + TREE_NODE_WIDTH / 2,
      y1: from.y + TREE_NODE_HEIGHT,
      x2: to.x + TREE_NODE_WIDTH / 2,
      y2: to.y,
    });
  }

  // Spouse links: horizontal connector between side-by-side partners.
  const spousePairs = new Set<string>();
  for (const relationship of relationships) {
    if (!SPOUSE_TYPES.includes(relationship.type)) continue;
    const a = nodeById.get(relationship.fromMemberId);
    const b = nodeById.get(relationship.toMemberId);
    if (!a || !b || a.memberId === b.memberId) continue;
    const key = [a.memberId, b.memberId].sort().join('|');
    if (spousePairs.has(key)) continue;
    spousePairs.add(key);
    const [left, right] = a.x <= b.x ? [a, b] : [b, a];
    const y = left.y + TREE_NODE_HEIGHT / 2;
    links.push({
      kind: 'spouse',
      fromMemberId: left.memberId,
      toMemberId: right.memberId,
      x1: left.x + TREE_NODE_WIDTH,
      y1: y,
      x2: right.x,
      y2: y,
    });
  }

  const levels: GenerationGroup[] = rows.map((row, d) => {
    const memberIds = row.flatMap((unitIndex) => units[unitIndex]!.map((member) => member.id));
    const membersInLevel = memberIds
      .map((memberId) => ({ member: byId.get(memberId)!, x: nodeById.get(memberId)?.x ?? 0 }))
      .sort((a, b) => a.x - b.x)
      .map((entry) => entry.member);
    return {
      depth: d,
      label: generationLabel(d),
      members: membersInLevel,
    };
  });

  return {
    width: maxRowWidth + TREE_PADDING * 2,
    height: TREE_PADDING * 2 + (maxDepth + 1) * TREE_NODE_HEIGHT + maxDepth * TREE_ROW_GAP,
    nodeWidth: TREE_NODE_WIDTH,
    nodeHeight: TREE_NODE_HEIGHT,
    nodes,
    links,
    levels,
    connected,
  };
}
