import { describe, expect, it } from 'vitest';
import { formatDate, friendlyEmailName, initialsFor, pluralize, roleLabel } from './format';

describe('format helpers', () => {
  it('builds a friendly display name from an email local part', () => {
    expect(friendlyEmailName('asha.rao@example.com')).toBe('Asha Rao');
    expect(friendlyEmailName('ravi_kumar@example.com')).toBe('Ravi Kumar');
    expect(friendlyEmailName(undefined)).toBe('there');
  });

  it('builds initials and handles missing values', () => {
    expect(initialsFor('asha.rao@example.com')).toBe('AR');
    expect(initialsFor('ravi@example.com')).toBe('R');
    expect(initialsFor(null)).toBe('MF');
  });

  it('formats dates and handles invalid values', () => {
    expect(formatDate('2026-12-24T10:00:00.000Z')).toMatch(/2026/);
    expect(formatDate(null)).toBe('—');
    expect(formatDate('not-a-date')).toBe('—');
  });

  it('labels roles and pluralizes counts', () => {
    expect(roleLabel('owner')).toBe('Owner');
    expect(roleLabel('admin')).toBe('Admin');
    expect(roleLabel('member')).toBe('Member');
    expect(pluralize(1, 'login')).toBe('1 login');
    expect(pluralize(2, 'login')).toBe('2 logins');
    expect(pluralize(2, 'invitation is', 'invitations are')).toBe('2 invitations are');
  });
});
