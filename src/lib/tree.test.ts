import { describe, expect, it } from 'vitest';
import {
  buildGenerations,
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
  });
});
