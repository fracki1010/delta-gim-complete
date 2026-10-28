import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
import type { AuthUser } from '../src/features/auth/types';
import { BookingPage } from '../src/features/booking/pages/BookingPage';
import type { CreditMovement, Pass, PassSummary } from '../src/features/passes/types';
import type { UserSummary } from '../src/features/users/types';
import { EMPTY_PROFILE } from './utils/userProfile';
import { renderWithProviders } from './utils/renderWithProviders';

const WAIT = { timeout: 5_000 } as const;

const member: AuthUser = {
  id: 'member-1',
  email: 'ada@example.com',
  displayName: 'Ada Lovelace',
  avatarUrl: null,
  roles: ['member'],
  tenantId: 'tenant-1',
  status: 'active',
};

const reception: AuthUser = {
  id: 'user-reception',
  email: 'reception@example.com',
  displayName: 'Reception',
  avatarUrl: null,
  roles: ['reception'],
  tenantId: 'tenant-1',
  status: 'active',
};

const ada: UserSummary = {
  ...EMPTY_PROFILE,
  id: 'member-1',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  roles: ['member'],
  status: 'active',
};

function makePass(overrides: Partial<Pass> = {}): Pass {
  return {
    id: 'pass-1',
    tenantId: 'tenant-1',
    userId: 'member-1',
    remaining: 3,
    granted: 5,
    type: 'pack',
    expiresAt: '2030-01-01T00:00:00.000Z',
    grantedBy: 'user-reception',
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const summary: PassSummary = {
  availableCredits: 3,
  activePasses: 1,
  nextExpiresAt: '2030-01-01T00:00:00.000Z',
};

const movements: CreditMovement[] = [
  {
    id: 'refund:booking-1',
    type: 'refund',
    at: '2026-03-02T10:00:00.000Z',
    credits: 1,
    bookingId: 'booking-1',
    sessionId: 'session-1',
    activityName: 'CrossFit',
    startsAt: '2026-03-05T10:00:00.000Z',
    status: 'cancelled',
  },
  {
    id: 'consume:booking-1',
    type: 'consume',
    at: '2026-03-01T10:00:00.000Z',
    credits: 1,
    bookingId: 'booking-1',
    sessionId: 'session-1',
    activityName: 'CrossFit',
    startsAt: '2026-03-05T10:00:00.000Z',
    status: 'booked',
  },
  {
    id: 'pass:pass-1',
    type: 'grant',
    at: '2026-02-01T10:00:00.000Z',
    credits: 5,
    expiresAt: '2030-01-01T00:00:00.000Z',
    passId: 'pass-1',
  },
];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** Member stub: passes, the movement timeline and empty booking-page reads. */
function stubMemberTimeline(history: readonly CreditMovement[] = movements) {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname;

    if (path.endsWith('/passes/me/history')) return Promise.resolve(json({ movements: history }));
    if (path.endsWith('/passes/me')) {
      return Promise.resolve(json({ passes: [makePass()], summary }));
    }
    if (path.includes('/activities')) return Promise.resolve(json({ activities: [] }));
    if (path.includes('/sessions')) return Promise.resolve(json({ sessions: [] }));
    if (path.includes('/bookings')) return Promise.resolve(json({ bookings: [] }));
    return Promise.resolve(json({}));
  });

  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** Staff stub: directory search, member passes and member movements. */
function stubStaffTimeline(history: readonly CreditMovement[] = movements) {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname;

    if (path.endsWith('/passes/user/member-1/history')) {
      return Promise.resolve(json({ movements: history }));
    }
    if (path.includes('/passes/user/')) {
      return Promise.resolve(json({ passes: [makePass()], summary }));
    }
    if (path.includes('/users')) return Promise.resolve(json({ users: [ada] }));
    if (path.includes('/activities')) return Promise.resolve(json({ activities: [] }));
    if (path.includes('/sessions')) return Promise.resolve(json({ sessions: [] }));
    return Promise.resolve(json({}));
  });

  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderStaffPasses() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: 0 } },
  });
  const router = createMemoryRouter(routes, { initialEntries: ['/staff/passes'] });

  return renderWithProviders(<RouterProvider router={router} />, {
    queryClient,
    initialUser: reception,
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('member credit movements', () => {
  it('renders grants, consumptions and refunds in the movements tab', async () => {
    const fetchMock = stubMemberTimeline();
    const user = userEvent.setup();

    renderWithProviders(<BookingPage />, { initialUser: member });

    await user.click(await screen.findByTestId('passes-pill', {}, WAIT));
    const dialog = await screen.findByRole('dialog', {}, WAIT);
    await user.click(within(dialog).getByRole('tab', { name: 'Movimientos' }));

    expect(await within(dialog).findByText('Créditos otorgados', {}, WAIT)).toBeInTheDocument();
    expect(within(dialog).getByText('Reserva de clase')).toBeInTheDocument();
    expect(within(dialog).getByText('Devolución por cancelación')).toBeInTheDocument();

    expect(within(dialog).getByText('+5')).toBeInTheDocument();
    expect(within(dialog).getByText('-1')).toBeInTheDocument();
    expect(within(dialog).getByText('+1')).toBeInTheDocument();
    expect(within(dialog).getAllByText(/CrossFit/)).toHaveLength(2);

    expect(
      fetchMock.mock.calls.some(([input]) => String(input).includes('/passes/me/history')),
    ).toBe(true);
  });

  it('shows a Spanish empty state when the member has no movements', async () => {
    stubMemberTimeline([]);
    const user = userEvent.setup();

    renderWithProviders(<BookingPage />, { initialUser: member });

    await user.click(await screen.findByTestId('passes-pill', {}, WAIT));
    const dialog = await screen.findByRole('dialog', {}, WAIT);
    await user.click(within(dialog).getByRole('tab', { name: 'Movimientos' }));

    expect(
      await within(dialog).findByText(/Aún no tienes movimientos/, {}, WAIT),
    ).toBeInTheDocument();
  });
});

describe('staff credit movements', () => {
  it("shows the selected member's timeline next to their passes", async () => {
    const fetchMock = stubStaffTimeline();
    const user = userEvent.setup();

    renderStaffPasses();

    expect(await screen.findByRole('heading', { name: 'Pases' }, WAIT)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Buscar un socio'), 'ada');
    expect(await screen.findByText('Ada Lovelace', {}, WAIT)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Seleccionar' }));

    expect(
      await screen.findByRole('heading', { name: 'Movimientos de Ada Lovelace' }, WAIT),
    ).toBeInTheDocument();

    expect(await screen.findByText('Créditos otorgados', {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText('Reserva de clase')).toBeInTheDocument();
    expect(screen.getByText('Devolución por cancelación')).toBeInTheDocument();

    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).includes('/passes/user/member-1/history'),
      ),
    ).toBe(true);

    await waitFor(() =>
      expect(screen.getAllByTestId('credit-movement').length).toBe(movements.length),
    );
  });
});
