import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FamilyMember } from '@/types/domain';
import { FamilyPage } from './FamilyPage';

const mocks = vi.hoisted(() => ({
  loadFamilyMembers: vi.fn(),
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
  loadFamilyMembers: mocks.loadFamilyMembers,
  createFamilyMember: vi.fn(),
  updateFamilyMember: vi.fn(),
  deleteFamilyMember: vi.fn(),
}));

function member(overrides: Partial<FamilyMember> = {}): FamilyMember {
  return {
    id: 'm1',
    fullName: 'Aarav Rao',
    bloodGroup: 'O+',
    gender: 'male',
    dateOfBirth: '1990-05-10',
    anniversaryDate: null,
    nakshatra: 'Rohini',
    raashi: 'Vrishabha',
    qualification: 'Engineer',
    phone: '+91 98765 43210',
    email: 'aarav@example.test',
    address: 'Bengaluru',
    location: null,
    aadhaar: null,
    pan: null,
    passportNumber: null,
    drivingLicence: null,
    voterId: null,
    notes: 'Loves music',
    photoDataUrl: null,
    customFields: [],
    createdBy: 'owner-1',
    updatedBy: 'owner-1',
    createdAt: null,
    updatedAt: null,
    ...overrides,
  };
}

beforeEach(() => {
  mocks.loadFamilyMembers.mockReset().mockResolvedValue([
    member(),
    member({
      id: 'm2',
      fullName: 'Diya Rao',
      bloodGroup: null,
      gender: 'female',
      dateOfBirth: null,
      nakshatra: null,
      raashi: null,
      qualification: null,
      phone: null,
      email: null,
      address: null,
      notes: null,
    }),
  ]);
});

function renderPage() {
  return render(
    <MemoryRouter>
      <FamilyPage />
    </MemoryRouter>,
  );
}

describe('FamilyPage profile views', () => {
  it('shows tile, table and big tiles view controls beside refresh and switches views', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Aarav Rao' })).toBeInTheDocument();
    const tileButton = screen.getByRole('button', { name: 'Tile view' });
    const tableButton = screen.getByRole('button', { name: 'Table view' });
    const bigTilesButton = screen.getByRole('button', { name: 'Big tiles view' });
    expect(tileButton).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /refresh/i })).toBeInTheDocument();

    await user.click(tableButton);
    expect(tableButton).toHaveAttribute('aria-pressed', 'true');
    const table = screen.getByRole('table');
    expect(within(table).getByText('Aarav Rao')).toBeInTheDocument();
    expect(within(table).getByText('Rohini')).toBeInTheDocument();
    expect(within(table).queryByText('Loves music')).not.toBeInTheDocument();

    await user.click(bigTilesButton);
    expect(bigTilesButton).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByText('Loves music')).toBeInTheDocument();
    expect(screen.getByText('+91 98765 43210')).toBeInTheDocument();
    // Each big tile is collapsed by default behind its own View details toggle.
    const bigTileDetails = screen.getByText('View details').closest('details');
    expect(bigTileDetails).not.toBeNull();
    expect(bigTileDetails).not.toHaveAttribute('open');
    // Big tiles show two profiles side by side in a two-column grid.
    expect(screen.getByRole('heading', { name: 'Aarav Rao' }).closest('.grid')).toHaveClass('grid-cols-2');
  });
});
