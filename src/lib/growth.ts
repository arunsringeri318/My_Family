import type { GrowthEntry } from '@/types/domain';

export type GrowthField = 'weightKg' | 'heightCm';

export interface GrowthGroup {
  key: string;
  infantName: string;
  /** Measurements newest first. */
  entries: GrowthEntry[];
  latest: GrowthEntry;
}

/** Case- and spacing-insensitive key used to match an infant across entries. */
export function normalizeInfantKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function timestamp(value: string | null): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** Newest measurement date first; same-day entries fall back to creation time. */
export function sortGrowthEntries(entries: readonly GrowthEntry[]): GrowthEntry[] {
  return [...entries].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    const created = timestamp(b.createdAt) - timestamp(a.createdAt);
    if (created !== 0) return created;
    return a.id.localeCompare(b.id);
  });
}

/**
 * Groups measurements by infant name (case-insensitive) so each infant gets
 * their own history and latest weight/height, even if the name was typed with
 * slightly different spacing or capitals.
 */
export function groupGrowthEntries(entries: readonly GrowthEntry[]): GrowthGroup[] {
  const sorted = sortGrowthEntries(entries);
  const groups = new Map<string, GrowthEntry[]>();
  for (const entry of sorted) {
    const key = normalizeInfantKey(entry.infantName);
    if (!key) continue;
    const list = groups.get(key);
    if (list) list.push(entry);
    else groups.set(key, [entry]);
  }
  return [...groups.entries()].map(([key, groupEntries]) => ({
    key,
    infantName: groupEntries[0]!.infantName.trim().replace(/\s+/g, ' '),
    entries: groupEntries,
    latest: groupEntries[0]!,
  }));
}

/**
 * Difference between the two most recent non-empty readings of a measurement
 * in one group (newest minus previous). Null when there is nothing to compare.
 */
export function latestGrowthChange(entries: readonly GrowthEntry[], field: GrowthField): number | null {
  const readings = sortGrowthEntries(entries).filter((entry) => entry[field] !== null);
  if (readings.length < 2) return null;
  const latest = readings[0]![field] as number;
  const previous = readings[1]![field] as number;
  return Math.round((latest - previous) * 100) / 100;
}

/** Human-readable measurement with up to two decimals and its unit. */
export function formatGrowthValue(value: number | null, unit: 'kg' | 'cm'): string {
  if (value === null) return '—';
  return `${Number(value.toFixed(2)).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${unit}`;
}
