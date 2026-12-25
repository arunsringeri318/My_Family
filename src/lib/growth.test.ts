import { describe, expect, it } from 'vitest';
import type { GrowthEntry } from '@/types/domain';
import { formatGrowthValue, groupGrowthEntries, latestGrowthChange, sortGrowthEntries } from './growth';

function entry(id: string, overrides: Partial<GrowthEntry> = {}): GrowthEntry {
  return {
    id,
    infantName: 'Aarav',
    date: '2026-12-01',
    weightKg: 4.2,
    heightCm: 54,
    customFields: [],
    notes: null,
    createdBy: 'u1',
    updatedBy: 'u1',
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: null,
    ...overrides,
  };
}

describe('growth tracker helpers', () => {
  it('sorts measurements by date and then by creation time, newest first', () => {
    const sorted = sortGrowthEntries([
      entry('a', { date: '2026-10-01' }),
      entry('b', { date: '2026-12-01', createdAt: '2026-12-01T08:00:00.000Z' }),
      entry('c', { date: '2026-12-01', createdAt: '2026-12-01T09:00:00.000Z' }),
      entry('d', { date: '2026-11-01' }),
    ]);
    expect(sorted.map((item) => item.id)).toEqual(['c', 'b', 'd', 'a']);
  });

  it('groups infants case-insensitively and keeps each group newest first', () => {
    const groups = groupGrowthEntries([
      entry('a1', { infantName: 'Aarav', date: '2026-10-01' }),
      entry('b1', { infantName: 'Diya', date: '2026-11-11' }),
      entry('a2', { infantName: '  aarav  ', date: '2026-12-05' }),
      entry('bad', { infantName: '   ' }),
    ]);
    expect(groups.map((group) => group.key)).toEqual(['aarav', 'diya']);
    expect(groups[0]?.infantName).toBe('aarav');
    expect(groups[0]?.entries.map((item) => item.id)).toEqual(['a2', 'a1']);
    expect(groups[0]?.latest.id).toBe('a2');
    expect(groups[1]?.latest.id).toBe('b1');
  });

  it('compares only non-empty readings for the latest change', () => {
    const entries = [
      entry('latest', { date: '2026-12-05', weightKg: 6.4, heightCm: null }),
      entry('middle', { date: '2026-11-05', weightKg: null, heightCm: 60 }),
      entry('older', { date: '2026-10-05', weightKg: 6.1, heightCm: 57 }),
    ];
    expect(latestGrowthChange(entries, 'weightKg')).toBe(0.3);
    expect(latestGrowthChange(entries, 'heightCm')).toBe(3);
    expect(latestGrowthChange([entries[0]!], 'weightKg')).toBeNull();
  });

  it('formats measurements with units and handles missing values', () => {
    expect(formatGrowthValue(4.2, 'kg')).toBe('4.2 kg');
    expect(formatGrowthValue(54, 'cm')).toBe('54 cm');
    expect(formatGrowthValue(4.256, 'kg')).toBe('4.26 kg');
    expect(formatGrowthValue(null, 'cm')).toBe('—');
  });
});
