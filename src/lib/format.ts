import type { FamilyRole, FamilyUserStatus, InviteRole } from '@/types/domain';

export const ROLE_LABEL: Record<FamilyRole, string> = {
  owner: 'Owner',
  admin: 'Admin',
  member: 'Member',
};

export const STATUS_LABEL: Record<FamilyUserStatus, string> = {
  active: 'Active',
  disabled: 'Disabled',
  removed: 'Removed',
};

export function roleLabel(role: FamilyRole | InviteRole): string {
  return ROLE_LABEL[role as FamilyRole] ?? role;
}

export function formatDate(value: string | null | undefined, options?: Intl.DateTimeFormatOptions): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, options ?? { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

export function formatDateTime(value: string | null | undefined): string {
  return formatDate(value, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function friendlyEmailName(email: string | undefined | null): string {
  if (!email) return 'there';
  const local = email.split('@')[0] ?? email;
  const cleaned = local.replace(/[._-]+/g, ' ').trim();
  if (!cleaned) return 'there';
  return cleaned
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function initialsFor(email: string | undefined | null): string {
  if (!email) return 'MF';
  const name = friendlyEmailName(email);
  const parts = name.split(' ').filter(Boolean);
  if (parts.length === 0) return 'MF';
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return `${first}${last}`.toUpperCase() || 'MF';
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
