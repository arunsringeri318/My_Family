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
  /** Next occurrence on or after today, or the occurrence being shown in a month view. */
  nextDate: string;
  /** Whole years being marked at this occurrence (birthdays/anniversaries). */
  years: number | null;
  eventId: string | null;
  memberId: string | null;
}

export interface CalendarDayCell {
  /** YYYY-MM-DD for this cell, including leading/trailing days from adjacent months. */
  date: string;
  day: number;
  inMonth: boolean;
  isToday: boolean;
  items: UpcomingItem[];
}

export interface CalendarMonthGrid {
  year: number;
  /** Zero-based month (0 = January). */
  month: number;
  /** Whole weeks covering the month, each with seven Sunday-to-Saturday cells. */
  days: CalendarDayCell[];
  totalItems: number;
}

interface DateParts {
  year: number;
  month: number;
  day: number;
}

const KIND_ORDER: Record<UpcomingKind, number> = { birthday: 0, anniversary: 1, custom: 2 };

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

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * The yearly occurrence in a given year. A 29 February date falls on 28
 * February in non-leap years so it never spills into March.
 */
function occurrenceInYear(parts: DateParts, year: number): Date {
  const day = parts.month === 2 && parts.day === 29 && !isLeapYear(year) ? 28 : parts.day;
  return new Date(year, parts.month - 1, day);
}

/** Next yearly occurrence on or after today. */
function nextYearlyOccurrence(parts: DateParts, today: Date): Date {
  const base = startOfDay(today);
  let candidate = occurrenceInYear(parts, base.getFullYear());
  if (candidate.getTime() < base.getTime()) {
    candidate = occurrenceInYear(parts, base.getFullYear() + 1);
  }
  return candidate;
}

function sortCalendarItems(items: UpcomingItem[]): UpcomingItem[] {
  return items.sort((a, b) => {
    if (a.nextDate !== b.nextDate) return a.nextDate.localeCompare(b.nextDate);
    const kind = KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
    if (kind !== 0) return kind;
    return a.title.localeCompare(b.title);
  });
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

  return sortCalendarItems(items);
}

/** Upcoming custom events whose date is already in the past. */
export function pastCustomEvents(events: readonly FamilyEvent[], today = new Date()): FamilyEvent[] {
  const todayIso = toIso(startOfDay(today));
  return events
    .filter((event) => !event.recurring && event.date < todayIso)
    .sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Builds a complete Sunday-to-Saturday month grid with birthdays,
 * anniversaries and events placed on every matching day, including leading
 * and trailing days borrowed from adjacent months. Yearly dates repeat in
 * every viewed year; one-time custom events only appear in their own year.
 */
export function buildMonthCalendar(
  members: readonly FamilyMember[],
  events: readonly FamilyEvent[],
  year: number,
  month: number,
  today = new Date(),
): CalendarMonthGrid {
  const firstOfMonth = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const leading = firstOfMonth.getDay();
  const cellCount = Math.ceil((leading + daysInMonth) / 7) * 7;
  const todayIso = toIso(startOfDay(today));
  let totalItems = 0;
  const days: CalendarDayCell[] = [];

  for (let index = 0; index < cellCount; index += 1) {
    const date = new Date(year, month, 1 - leading + index);
    const iso = toIso(date);
    const cellYear = date.getFullYear();
    const cellTime = date.getTime();
    const items: UpcomingItem[] = [];

    if (cellYear >= 1) {
      for (const member of members) {
        if (!member.dateOfBirth) continue;
        const parts = parseIsoParts(member.dateOfBirth);
        if (!parts || cellYear < parts.year) continue;
        if (occurrenceInYear(parts, cellYear).getTime() === cellTime) {
          items.push({
            key: `birthday-${member.id}`,
            kind: 'birthday',
            title: member.fullName,
            subtitle: 'Birthday',
            date: member.dateOfBirth,
            nextDate: iso,
            years: cellYear - parts.year,
            eventId: null,
            memberId: member.id,
          });
        }
      }

      for (const member of members) {
        if (!member.anniversaryDate) continue;
        const parts = parseIsoParts(member.anniversaryDate);
        if (!parts || cellYear < parts.year) continue;
        if (occurrenceInYear(parts, cellYear).getTime() === cellTime) {
          items.push({
            key: `anniversary-${member.id}`,
            kind: 'anniversary',
            title: `${member.fullName}’s anniversary`,
            subtitle: 'Anniversary',
            date: member.anniversaryDate,
            nextDate: iso,
            years: cellYear - parts.year,
            eventId: null,
            memberId: member.id,
          });
        }
      }

      for (const event of events) {
        const parts = parseIsoParts(event.date);
        if (!parts) continue;
        if (event.recurring) {
          if (cellYear < parts.year) continue;
          if (occurrenceInYear(parts, cellYear).getTime() !== cellTime) continue;
          items.push({
            key: `event-${event.id}`,
            kind: event.type,
            title: event.title,
            subtitle: event.type === 'anniversary' ? 'Anniversary' : 'Event',
            date: event.date,
            nextDate: iso,
            years: cellYear - parts.year,
            eventId: event.id,
            memberId: null,
          });
        } else if (event.date === iso) {
          items.push({
            key: `event-${event.id}`,
            kind: 'custom',
            title: event.title,
            subtitle: 'Event',
            date: event.date,
            nextDate: iso,
            years: null,
            eventId: event.id,
            memberId: null,
          });
        }
      }
    }

    sortCalendarItems(items);
    const inMonth = date.getMonth() === month && cellYear === year;
    if (inMonth) totalItems += items.length;
    days.push({ date: iso, day: date.getDate(), inMonth, isToday: iso === todayIso, items });
  }

  return { year, month, days, totalItems };
}
