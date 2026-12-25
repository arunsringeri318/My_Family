import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FamilyMember, GrowthEntry } from '@/types/domain';
import { GrowthTracker } from './GrowthTracker';

const mocks = vi.hoisted(() => ({
  loadFamilyGrowthEntries: vi.fn(),
  loadFamilyMembers: vi.fn(),
  createFamilyGrowthEntry: vi.fn(),
  updateFamilyGrowthEntry: vi.fn(),
  deleteFamilyGrowthEntry: vi.fn(),
}));

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({
    user: { uid: 'owner-1', email: 'owner@example.test' },
    membership: {
      role: 'owner',
      family: { id: 'family-1', name: 'Rao Family', adultAgeThreshold: 18 },
    },
  }),
}));

vi.mock('@/lib/family-data', () => ({
  loadFamilyGrowthEntries: mocks.loadFamilyGrowthEntries,
  loadFamilyMembers: mocks.loadFamilyMembers,
  createFamilyGrowthEntry: mocks.createFamilyGrowthEntry,
  updateFamilyGrowthEntry: mocks.updateFamilyGrowthEntry,
  deleteFamilyGrowthEntry: mocks.deleteFamilyGrowthEntry,
}));

function member(fullName: string, id = fullName): FamilyMember {
  return {
    id,
    fullName,
    bloodGroup: null,
    gender: null,
    dateOfBirth: null,
    anniversaryDate: null,
    nakshatra: null,
    raashi: null,
    qualification: null,
    phone: null,
    email: null,
    address: null,
    location: null,
    aadhaar: null,
    pan: null,
    passportNumber: null,
    drivingLicence: null,
    voterId: null,
    notes: null,
    photoDataUrl: null,
    customFields: [],
    createdBy: 'owner-1',
    updatedBy: 'owner-1',
    createdAt: null,
    updatedAt: null,
  };
}

function growthEntry(overrides: Partial<GrowthEntry> = {}): GrowthEntry {
  return {
    id: 'g1',
    infantName: 'Aarav',
    date: '2026-12-01',
    weightKg: 4.2,
    heightCm: 54,
    customFields: [],
    notes: null,
    createdBy: 'owner-1',
    updatedBy: 'owner-1',
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: null,
    ...overrides,
  };
}

beforeEach(() => {
  mocks.loadFamilyGrowthEntries.mockReset().mockResolvedValue([]);
  mocks.loadFamilyMembers.mockReset().mockResolvedValue([]);
  mocks.createFamilyGrowthEntry.mockReset().mockResolvedValue('new-entry');
  mocks.updateFamilyGrowthEntry.mockReset().mockResolvedValue(undefined);
  mocks.deleteFamilyGrowthEntry.mockReset().mockResolvedValue(undefined);
});

describe('GrowthTracker infant dropdown', () => {
  it('fills the infant dropdown from family profiles and saves the selected name', async () => {
    mocks.loadFamilyMembers.mockResolvedValue([member('Aarav Rao', 'm2'), member('Diya Rao', 'm1')]);
    mocks.loadFamilyGrowthEntries.mockResolvedValue([growthEntry({ infantName: 'Old Name' })]);

    const user = userEvent.setup();
    render(<GrowthTracker />);

    await waitFor(() => expect(mocks.loadFamilyMembers).toHaveBeenCalledWith('family-1'));
    await user.click(screen.getByRole('button', { name: /^add measurement$/i }));

    const trigger = screen.getByRole('combobox', { name: /infant’s name/i });
    expect(trigger).toHaveTextContent('Select infant');
    await user.click(trigger);

    const options = screen.getAllByRole('option').map((option) => option.textContent?.trim());
    expect(options).toEqual(['Select infant', 'Aarav Rao', 'Diya Rao', 'Old Name', 'Other name…']);

    await user.click(screen.getByRole('option', { name: 'Diya Rao' }));
    expect(trigger).toHaveTextContent('Diya Rao');
    await user.type(screen.getByLabelText(/weight \(kg\)/i), '4.25');
    await user.click(within(document.querySelector('form') as HTMLFormElement).getByRole('button', { name: /^add measurement$/i }));

    await waitFor(() => expect(mocks.createFamilyGrowthEntry).toHaveBeenCalledTimes(1));
    expect(mocks.createFamilyGrowthEntry).toHaveBeenCalledWith(
      'family-1',
      expect.objectContaining({ infantName: 'Diya Rao', weightKg: '4.25' }),
    );
  });

  it('prefers the family-profile spelling when adding to an existing infant group', async () => {
    mocks.loadFamilyMembers.mockResolvedValue([member('Aarav Rao', 'm1')]);
    mocks.loadFamilyGrowthEntries.mockResolvedValue([growthEntry({ infantName: 'aarav rao' })]);

    const user = userEvent.setup();
    render(<GrowthTracker />);

    await screen.findByRole('heading', { name: /aarav rao/i });
    await user.click(screen.getByRole('button', { name: /add a measurement for aarav rao/i }));

    const trigger = screen.getByRole('combobox', { name: /infant’s name/i });
    expect(trigger).toHaveTextContent('Aarav Rao');
    await user.click(trigger);

    const options = screen.getAllByRole('option').map((option) => option.textContent?.trim());
    expect(options.filter((label) => label?.toLowerCase() === 'aarav rao')).toEqual(['Aarav Rao']);
  });

  it('keeps each infant’s measurement history collapsed by default', async () => {
    mocks.loadFamilyGrowthEntries.mockResolvedValue([growthEntry({ infantName: 'Aarav', notes: 'Doctor visit' })]);
    render(<GrowthTracker />);

    const summary = await screen.findByText(/view details \(1 entry\)/i);
    const history = summary.closest('details');
    expect(history).not.toBeNull();
    expect(history).not.toHaveAttribute('open');
    expect(screen.getByRole('button', { name: /edit growth measurement/i })).toBeInTheDocument();
  });

  it('lets the person type a different name through “Other name…”', async () => {
    mocks.loadFamilyMembers.mockResolvedValue([member('Aarav Rao', 'm1')]);
    const user = userEvent.setup();
    render(<GrowthTracker />);

    await waitFor(() => expect(mocks.loadFamilyMembers).toHaveBeenCalled());
    await user.click(screen.getByRole('button', { name: /^add measurement$/i }));
    await user.click(screen.getByRole('combobox', { name: /infant’s name/i }));
    await user.click(screen.getByRole('option', { name: 'Other name…' }));

    const input = screen.getByLabelText(/infant’s name/i) as HTMLInputElement;
    expect(input.tagName).toBe('INPUT');
    await user.type(input, 'Meera');
    await user.type(screen.getByLabelText(/height \(cm\)/i), '52');
    await user.click(within(document.querySelector('form') as HTMLFormElement).getByRole('button', { name: /^add measurement$/i }));

    await waitFor(() => expect(mocks.createFamilyGrowthEntry).toHaveBeenCalledTimes(1));
    expect(mocks.createFamilyGrowthEntry).toHaveBeenCalledWith(
      'family-1',
      expect.objectContaining({ infantName: 'Meera', heightCm: '52' }),
    );
  });
});
