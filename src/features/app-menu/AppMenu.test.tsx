import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import type { FamilyBackup } from '@/lib/backup';
import { AppMenu } from './AppMenu';

const mocks = vi.hoisted(() => ({
  exportFamilyBackup: vi.fn(),
  importFamilyBackup: vi.fn(),
  role: 'owner' as 'owner' | 'admin' | 'member',
}));

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({
    membership: {
      role: mocks.role,
      family: { id: 'family-1', name: 'Rao Family', adultAgeThreshold: 18 },
    },
  }),
}));

vi.mock('@/lib/backup-import', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/backup-import')>();
  return {
    ...actual,
    exportFamilyBackup: mocks.exportFamilyBackup,
    importFamilyBackup: mocks.importFamilyBackup,
  };
});

function emptyBackup(): FamilyBackup {
  return {
    format: 'my-family-backup',
    version: 1,
    exportedAt: '2026-12-25T10:00:00.000Z',
    family: { name: 'Rao Family', adultAgeThreshold: 18 },
    members: [],
    relationships: [],
    events: [],
    reminders: [],
    growthEntries: [],
  };
}

function renderMenu() {
  return render(
    <ThemeProvider>
      <AppMenu />
    </ThemeProvider>,
  );
}

beforeEach(() => {
  mocks.role = 'owner';
  mocks.exportFamilyBackup.mockReset().mockResolvedValue(emptyBackup());
  mocks.importFamilyBackup.mockReset().mockResolvedValue({
    members: 0,
    relationships: 0,
    events: 0,
    reminders: 0,
    growthEntries: 0,
  });
});

describe('AppMenu', () => {
  it('shows install, export and import options for owners and admins', async () => {
    const user = userEvent.setup();
    renderMenu();

    await user.click(screen.getByRole('button', { name: 'More options' }));

    expect(screen.getByRole('menuitem', { name: /install app/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /export data/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /import data/i })).toBeInTheDocument();
  });

  it('hides export and import from plain members', async () => {
    mocks.role = 'member';
    const user = userEvent.setup();
    renderMenu();

    await user.click(screen.getByRole('button', { name: 'More options' }));

    expect(screen.getByRole('menuitem', { name: /install app/i })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /export data/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /import data/i })).not.toBeInTheDocument();
  });

  it('opens install instructions from the menu', async () => {
    const user = userEvent.setup();
    renderMenu();

    await user.click(screen.getByRole('button', { name: 'More options' }));
    await user.click(screen.getByRole('menuitem', { name: /install app/i }));

    expect(screen.getByRole('dialog', { name: 'Install app' })).toBeInTheDocument();
    expect(screen.getByText(/install app/i, { selector: 'span' })).toBeInTheDocument();
  });

  it('changes the appearance theme from the three-dot menu', async () => {
    window.localStorage.clear();
    const user = userEvent.setup();
    renderMenu();

    await user.click(screen.getByRole('button', { name: 'More options' }));
    const dark = screen.getByRole('menuitemradio', { name: 'Dark' });
    expect(dark).toHaveAttribute('aria-checked', 'false');

    await user.click(dark);

    expect(window.localStorage.getItem('my-family-theme')).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'More options' }));
    expect(screen.getByRole('menuitemradio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true');
  });

  it('exports a JSON backup for an owner', async () => {
    const createObjectURL = vi.fn(() => 'blob:backup');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    const user = userEvent.setup();
    renderMenu();

    await user.click(screen.getByRole('button', { name: 'More options' }));
    await user.click(screen.getByRole('menuitem', { name: /export data/i }));

    await waitFor(() => expect(mocks.exportFamilyBackup).toHaveBeenCalledTimes(1));
    expect(mocks.exportFamilyBackup).toHaveBeenCalledWith({
      id: 'family-1',
      name: 'Rao Family',
      adultAgeThreshold: 18,
    });
    await waitFor(() => expect(clickSpy).toHaveBeenCalledTimes(1));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const link = clickSpy.mock.instances[0] as unknown as HTMLAnchorElement;
    expect(link.download).toMatch(/^my-family-rao-family-\d{4}-\d{2}-\d{2}\.json$/);

    clickSpy.mockRestore();
  });

  it('previews a selected backup file and imports only after confirmation', async () => {
    const user = userEvent.setup();
    const { container } = renderMenu();
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).not.toBeNull();

    const file = new File([JSON.stringify(emptyBackup())], 'my-family-backup.json', {
      type: 'application/json',
    });
    await user.upload(fileInput, file);

    expect(await screen.findByRole('dialog', { name: 'Import family data?' })).toBeInTheDocument();
    expect(screen.getByText('my-family-backup.json')).toBeInTheDocument();
    expect(mocks.importFamilyBackup).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /import empty backup/i }));

    await waitFor(() => expect(mocks.importFamilyBackup).toHaveBeenCalledTimes(1));
    expect(mocks.importFamilyBackup.mock.calls[0]?.[0]).toBe('family-1');
    expect(await screen.findByRole('dialog', { name: 'Import complete' })).toBeInTheDocument();
    expect(screen.getByText(/did not contain any records/i)).toBeInTheDocument();
  });

  it('explains why an unrelated file cannot be imported', async () => {
    const user = userEvent.setup();
    const { container } = renderMenu();
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;

    const file = new File([JSON.stringify({ hello: 'world' })], 'notes.json', { type: 'application/json' });
    await user.upload(fileInput, file);

    expect(await screen.findByRole('dialog', { name: 'Could not import this file' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/not a My Family backup/i);
    expect(mocks.importFamilyBackup).not.toHaveBeenCalled();
  });
});
