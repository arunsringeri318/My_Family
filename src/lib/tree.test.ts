import { describe, expect, it } from 'vitest';
import {
  TREE_NODE_HEIGHT,
  TREE_NODE_WIDTH,
  TREE_SPOUSE_GAP,
  buildGenerations,
  buildTreeLayout,
  isDuplicateRelationship,
  relationshipSentence,
  wouldCreateParentCycle,
} from './tree';
import type { FamilyMember, FamilyRelationship } from '@/types/domain';

function member(id: string, fullName: string): FamilyMember {
  return {
    id,
    fullName,
    bloodGroup: null,
    gender: null,
    dateOfBirth: null,
    anniversaryDate: null,
    nakshatra: null,
    raashi: null,
    qualification: null,
    phone: null,
    email: null,
    address: null,
    location: null,
    aadhaar: null,
    pan: null,
    passportNumber: null,
    drivingLicence: null,
    voterId: null,
    notes: null,
    photoDataUrl: null,
    customFields: [],
    createdBy: 'u1',
    updatedBy: 'u1',
    createdAt: null,
    updatedAt: null,
  };
}

function rel(id: string, fromMemberId: string, toMemberId: string, type: FamilyRelationship['type']): FamilyRelationship {
  return { id, fromMemberId, toMemberId, type, createdBy: 'u1', createdAt: null };
}

describe('family tree helpers', () => {
  const members = [member('a', 'Grandparent'), member('b', 'Parent'), member('c', 'Child'), member('d', 'Partner')];
  const relationships = [rel('r1', 'a', 'b', 'parent'), rel('r2', 'b', 'c', 'parent'), rel('r3', 'b', 'd', 'spouse')];

  it('groups profiles into generations from parent links', () => {
    const groups = buildGenerations(members, relationships);
    expect(groups.map((group) => group.members.map((m) => m.id))).toEqual([['a'], ['b', 'd'], ['c']]);
  });

  it('detects parent cycles and duplicate links', () => {
    expect(wouldCreateParentCycle(relationships, 'c', 'a')).toBe(true);
    expect(wouldCreateParentCycle(relationships, 'a', 'd')).toBe(false);
    expect(isDuplicateRelationship(relationships, { fromMemberId: 'b', toMemberId: 'a', type: 'parent' })).toBe(false);
    expect(isDuplicateRelationship(relationships, { fromMemberId: 'b', toMemberId: 'a', type: 'spouse' })).toBe(false);
    expect(isDuplicateRelationship(relationships, { fromMemberId: 'd', toMemberId: 'b', type: 'spouse' })).toBe(true);
    expect(isDuplicateRelationship(relationships, { fromMemberId: 'c', toMemberId: 'b', type: 'son' })).toBe(true);
    expect(isDuplicateRelationship(relationships, { fromMemberId: 'd', toMemberId: 'b', type: 'husband' })).toBe(true);
  });

  it('handles extended relationship types in generations and cycles', () => {
    const extendedMembers = [
      member('gp', 'Grandfather'),
      member('p', 'Father'),
      member('m', 'Mother'),
      member('s', 'Son'),
      member('sil', 'Son-in-law'),
    ];
    const extendedRelations = [
      rel('r1', 'gp', 'p', 'father'),
      rel('r2', 's', 'p', 'son'),
      rel('r3', 's', 'm', 'son'),
      rel('r4', 'm', 'p', 'wife'),
      rel('r5', 'sil', 'p', 'son_in_law'),
    ];
    const groups = buildGenerations(extendedMembers, extendedRelations);
    expect(groups.map((group) => group.members.map((m) => m.id))).toEqual([['gp'], ['p', 'm'], ['s', 'sil']]);
    expect(wouldCreateParentCycle(extendedRelations, 'gp', 'p', 'son')).toBe(true);
    expect(wouldCreateParentCycle(extendedRelations, 'p', 'gp', 'son')).toBe(false);
    expect(wouldCreateParentCycle(extendedRelations, 'sil', 's', 'son_in_law')).toBe(false);
  });

  it('lays out a top-down tree with spouse pairs and connector links', () => {
    const layout = buildTreeLayout(members, relationships);
    const node = (id: string) => layout.nodes.find((entry) => entry.memberId === id)!;
    expect(layout.connected).toBe(true);
    expect(node('a').y).toBeLessThan(node('b').y);
    expect(node('b').y).toBe(node('d').y);
    expect(node('b').x + TREE_NODE_WIDTH + TREE_SPOUSE_GAP).toBe(node('d').x);
    expect(node('c').y).toBe(node('b').y + TREE_NODE_HEIGHT + 74);
    expect(layout.links.filter((link) => link.kind === 'ancestor')).toHaveLength(2);
    expect(layout.links.filter((link) => link.kind === 'spouse')).toHaveLength(1);
    const spouseLink = layout.links.find((link) => link.kind === 'spouse')!;
    expect(spouseLink.y1).toBe(node('b').y + TREE_NODE_HEIGHT / 2);
    expect(spouseLink.x1).toBe(node('b').x + TREE_NODE_WIDTH);
    expect(spouseLink.x2).toBe(node('d').x);
  });

  it('keeps unconnected profiles visible on the same top row', () => {
    const layout = buildTreeLayout([member('x', 'Zara'), member('y', 'Aarav')], []);
    expect(layout.connected).toBe(false);
    expect(layout.nodes.map((node) => node.memberId)).toEqual(['y', 'x']);
    expect(layout.nodes[0]!.y).toBe(layout.nodes[1]!.y);
    expect(layout.links).toEqual([]);
    expect(buildTreeLayout([], [])).toMatchObject({ width: 0, height: 0, nodes: [], levels: [] });
  });

  it('builds readable relationship sentences', () => {
    const nameOf = (id: string) => members.find((m) => m.id === id)?.fullName ?? 'Unknown';
    expect(relationshipSentence({ fromMemberId: 'a', toMemberId: 'b', type: 'parent' }, nameOf)).toBe(
      'Grandparent is a parent of Parent',
    );
    expect(relationshipSentence({ fromMemberId: 'b', toMemberId: 'd', type: 'spouse' }, nameOf)).toBe(
      'Parent and Partner are spouses',
    );
    expect(relationshipSentence({ fromMemberId: 'b', toMemberId: 'c', type: 'sibling' }, nameOf)).toBe(
      'Parent and Child are siblings',
    );
    expect(relationshipSentence({ fromMemberId: 'c', toMemberId: 'b', type: 'daughter' }, nameOf)).toBe(
      'Child is the daughter of Parent',
    );
    expect(relationshipSentence({ fromMemberId: 'd', toMemberId: 'b', type: 'husband' }, nameOf)).toBe(
      'Partner is the husband of Parent',
    );
  });
});
