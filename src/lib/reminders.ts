import type { FamilyReminder } from '@/types/domain';

export type ReminderState = 'overdue' | 'today' | 'upcoming' | 'done';

function localIsoDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function localTime(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/**
 * Reminder status relative to now. A reminder with no time becomes due on its
 * date; one with a time is overdue only after that time has passed.
 */
export function reminderState(reminder: Pick<FamilyReminder, 'date' | 'time' | 'done'>, now = new Date()): ReminderState {
  if (reminder.done) return 'done';
  const today = localIsoDate(now);
  if (reminder.date < today) return 'overdue';
  if (reminder.date > today) return 'upcoming';
  if (reminder.time && reminder.time < localTime(now)) return 'overdue';
  return 'today';
}

/** Open reminders sorted by due date/time, then completed ones newest first. */
export function sortReminders(reminders: readonly FamilyReminder[], now = new Date()): FamilyReminder[] {
  const weight: Record<ReminderState, number> = { overdue: 0, today: 1, upcoming: 2, done: 3 };
  return [...reminders].sort((a, b) => {
    const stateA = reminderState(a, now);
    const stateB = reminderState(b, now);
    if (stateA !== stateB) return weight[stateA] - weight[stateB];
    const keyA = `${a.date} ${a.time ?? '00:00'}`;
    const keyB = `${b.date} ${b.time ?? '00:00'}`;
    if (stateA === 'done') return keyB.localeCompare(keyA) || a.title.localeCompare(b.title);
    return keyA.localeCompare(keyB) || a.title.localeCompare(b.title);
  });
}

export function openReminderCount(reminders: readonly FamilyReminder[], now = new Date()): number {
  return reminders.filter((reminder) => !reminder.done && reminderState(reminder, now) !== 'upcoming').length;
}

/** Formats "14:05" as a localized short time; returns null when empty/invalid. */
export function formatReminderTime(time: string | null | undefined): string | null {
  if (!time) return null;
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(2000, 0, 1, hours, minutes));
}
