import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsPage } from './SettingsPage';

const mocks = vi.hoisted(() => ({
  loadFamilyReminders: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({
    user: { uid: 'owner-1', email: 'owner@example.test', emailVerified: true },
    membership: {
      role: 'owner',
      joinedAt: '2026-01-10T00:00:00.000Z',
      family: { id: 'family-1', name: 'Rao Family', adultAgeThreshold: 18 },
    },
    signOut: mocks.signOut,
    refreshMembership: vi.fn(),
  }),
}));

vi.mock('@/lib/family-data', () => ({
  loadFamilyReminders: mocks.loadFamilyReminders,
  createFamilyReminder: vi.fn(),
  deleteFamilyReminder: vi.fn(),
  setFamilyReminderDone: vi.fn(),
  updateFamilyReminder: vi.fn(),
}));

beforeEach(() => {
  mocks.loadFamilyReminders.mockReset().mockResolvedValue([]);
  mocks.signOut.mockReset().mockResolvedValue(undefined);
});

describe('SettingsPage', () => {
  it('contains account, family details, access and the full reminders section without install or appearance tiles', async () => {
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    );

    expect(screen.getByText('Your account')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Family details' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Family access' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Reminders' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Install app' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Appearance' })).not.toBeInTheDocument();

    expect(await screen.findByText('No reminders yet')).toBeInTheDocument();
    expect(mocks.loadFamilyReminders).toHaveBeenCalledWith('family-1');
  });

  it('opens the reminder form from the settings reminders section', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: /^add reminder$/i }));
    expect(screen.getByRole('heading', { name: 'Add a reminder' })).toBeInTheDocument();
  });
});
