import { describe, expect, it } from 'vitest';
import { formatReminderTime, openReminderCount, reminderState, sortReminders } from './reminders';
import type { FamilyReminder } from '@/types/domain';

function reminder(
  id: string,
  title: string,
  date: string,
  time: string | null,
  done = false,
): FamilyReminder {
  return {
    id,
    title,
    date,
    time,
    notes: null,
    done,
    createdBy: 'u1',
    updatedBy: 'u1',
    createdAt: null,
    updatedAt: null,
  };
}

describe('reminder helpers', () => {
  const now = new Date(2026, 11, 24, 10, 30); // 24 Dec 2026, 10:30 local

  it('classifies overdue, today, upcoming and done reminders', () => {
    expect(reminderState(reminder('a', 'A', '2026-12-23', null), now)).toBe('overdue');
    expect(reminderState(reminder('b', 'B', '2026-12-24', '10:00'), now)).toBe('overdue');
    expect(reminderState(reminder('c', 'C', '2026-12-24', '11:00'), now)).toBe('today');
    expect(reminderState(reminder('d', 'D', '2026-12-24', null), now)).toBe('today');
    expect(reminderState(reminder('e', 'E', '2026-12-25', null), now)).toBe('upcoming');
    expect(reminderState(reminder('f', 'F', '2026-12-20', null, true), now)).toBe('done');
  });

  it('sorts open reminders by urgency and completed ones last', () => {
    const sorted = sortReminders(
      [
        reminder('done', 'Done item', '2026-12-20', null, true),
        reminder('upcoming', 'Upcoming item', '2026-12-25', null),
        reminder('today', 'Today item', '2026-12-24', null),
        reminder('overdue', 'Overdue item', '2026-12-22', null),
      ],
      now,
    );
    expect(sorted.map((item) => item.id)).toEqual(['overdue', 'today', 'upcoming', 'done']);
  });

  it('counts due or overdue open reminders and formats times', () => {
    const list = [
      reminder('a', 'A', '2026-12-24', null),
      reminder('b', 'B', '2026-12-20', null),
      reminder('c', 'C', '2026-12-30', null),
      reminder('d', 'D', '2026-12-20', null, true),
    ];
    expect(openReminderCount(list, now)).toBe(2);
    expect(formatReminderTime('09:05')).toMatch(/9:05/);
    expect(formatReminderTime(null)).toBeNull();
    expect(formatReminderTime('25:00')).toBeNull();
  });
});
