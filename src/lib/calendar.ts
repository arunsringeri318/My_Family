import type { FamilyEvent, FamilyMember } from '@/types/domain';

export type UpcomingKind = 'birthday' | 'anniversary' | 'custom';

export interface UpcomingItem {
  key: string;
  kind: UpcomingKind;
  title: string;
  /** Person or event type shown under the title. */
  subtitle: string;
  /** Original YYYY-MM-DD stored value. */
  date: string;
  /** Next occurrence on or after today, as YYYY-MM-DD. */
  nextDate: string;
  /** Whole years being marked at this occurrence (birthdays/anniversaries). */
  years: number | null;
  eventId: string | null;
  memberId: string | null;
}

interface DateParts {
  year: number;
  month: number;
  day: number;
}

function parseIsoParts(value: string): DateParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(year, month - 1, day);
  if (check.getFullYear() !== year || check.getMonth() !== month - 1 || check.getDate() !== day) return null;
  return { year, month, day };
}

function toIso(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Next yearly occurrence on or after today. */
function nextYearlyOccurrence(parts: DateParts, today: Date): Date {
  const base = startOfDay(today);
  let candidate = new Date(base.getFullYear(), parts.month - 1, parts.day);
  if (candidate.getTime() < base.getTime()) {
    candidate = new Date(base.getFullYear() + 1, parts.month - 1, parts.day);
  }
  return candidate;
}

/**
 * Builds the sorted upcoming list shown on the Calendar and Home pages.
 * Birthdays come from member profiles; anniversaries and custom events come
 * from the events collection.
 */
export function buildUpcoming(
  members: readonly FamilyMember[],
  events: readonly FamilyEvent[],
  today = new Date(),
): UpcomingItem[] {
  const base = startOfDay(today);
  const items: UpcomingItem[] = [];

  for (const member of members) {
    if (!member.dateOfBirth) continue;
    const parts = parseIsoParts(member.dateOfBirth);
    if (!parts) continue;
    const next = nextYearlyOccurrence(parts, base);
    items.push({
      key: `birthday-${member.id}`,
      kind: 'birthday',
      title: member.fullName,
      subtitle: 'Birthday',
      date: member.dateOfBirth,
      nextDate: toIso(next),
      years: next.getFullYear() - parts.year,
      eventId: null,
      memberId: member.id,
    });
  }

  for (const member of members) {
    if (!member.anniversaryDate) continue;
    const parts = parseIsoParts(member.anniversaryDate);
    if (!parts) continue;
    const next = nextYearlyOccurrence(parts, base);
    items.push({
      key: `anniversary-${member.id}`,
      kind: 'anniversary',
      title: `${member.fullName}’s anniversary`,
      subtitle: 'Anniversary',
      date: member.anniversaryDate,
      nextDate: toIso(next),
      years: next.getFullYear() - parts.year,
      eventId: null,
      memberId: member.id,
    });
  }

  for (const event of events) {
    const parts = parseIsoParts(event.date);
    if (!parts) continue;
    if (event.recurring) {
      const next = nextYearlyOccurrence(parts, base);
      items.push({
        key: `event-${event.id}`,
        kind: event.type,
        title: event.title,
        subtitle: event.type === 'anniversary' ? 'Anniversary' : 'Event',
        date: event.date,
        nextDate: toIso(next),
        years: next.getFullYear() - parts.year,
        eventId: event.id,
        memberId: null,
      });
    } else {
      const next = new Date(parts.year, parts.month - 1, parts.day);
      if (next.getTime() < base.getTime()) continue;
      items.push({
        key: `event-${event.id}`,
        kind: 'custom',
        title: event.title,
        subtitle: 'Event',
        date: event.date,
        nextDate: toIso(next),
        years: null,
        eventId: event.id,
        memberId: null,
      });
    }
  }

  return items.sort((a, b) => (a.nextDate === b.nextDate ? a.title.localeCompare(b.title) : a.nextDate.localeCompare(b.nextDate)));
}

/** Upcoming custom events whose date is already in the past. */
export function pastCustomEvents(events: readonly FamilyEvent[], today = new Date()): FamilyEvent[] {
  const todayIso = toIso(startOfDay(today));
  return events
    .filter((event) => !event.recurring && event.date < todayIso)
    .sort((a, b) => b.date.localeCompare(a.date));
}
