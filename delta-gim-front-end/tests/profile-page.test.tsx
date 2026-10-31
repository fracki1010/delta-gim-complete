import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
import type { AuthUser } from '../src/features/auth/types';
import type { MembershipView } from '../src/features/memberships/types';
import type { CreditMovement, Pass, PassSummary } from '../src/features/passes/types';
import { ProfilePage } from '../src/features/profile/pages/ProfilePage';
import { renderWithProviders, renderWithRouter } from './utils/renderWithProviders';

const WAIT = { timeout: 5_000 } as const;

const member: AuthUser = {
  id: 'member-1',
  email: 'ada@example.com',
  displayName: 'Ada Lovelace',
  avatarUrl: null,
  roles: ['member'],
  tenantId: 'tenant-1',
  status: 'active',
  memberNumber: 42,
};

const pass: Pass = {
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
};

const summary: PassSummary = {
  availableCredits: 3,
  activePasses: 1,
  nextExpiresAt: '2030-01-01T00:00:00.000Z',
};

const movements: CreditMovement[] = [
  {
    id: 'pass:pass-1',
    type: 'grant',
    at: '2026-02-01T10:00:00.000Z',
    credits: 5,
    expiresAt: '2030-01-01T00:00:00.000Z',
    passId: 'pass-1',
  },
];

const membership: MembershipView = {
  id: 'membership-1',
  tenantId: 'tenant-1',
  userId: 'member-1',
  plan: 'Mensual',
  status: 'active',
  startsAt: '2026-11-01T00:00:00.000Z',
  endsAt: '2026-12-31T23:59:59.000Z',
  grantedBy: 'user-reception',
  note: null,
  active: true,
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

interface StubOptions {
  readonly passes?: readonly Pass[];
  readonly summary?: PassSummary;
  readonly history?: readonly CreditMovement[];
  readonly failPasses?: boolean;
  /** Plan covering right now; `null` renders the "ask reception" hint. */
  readonly activeMembership?: MembershipView | null;
}

/** Stub the profile reads; every other member endpoint answers empty. */
function stubProfile({
  passes = [pass],
  summary: passSummary = summary,
  history = movements,
  failPasses = false,
  activeMembership = membership,
}: StubOptions = {}) {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname;

    if (path.endsWith('/memberships/me')) {
      return Promise.resolve(
        json({
          memberships: activeMembership ? [activeMembership] : [],
          active: activeMembership,
        }),
      );
    }
    if (path.endsWith('/passes/me/history')) return Promise.resolve(json({ movements: history }));
    if (path.endsWith('/passes/me')) {
      return failPasses
        ? Promise.resolve(json({ error: { code: 'INTERNAL', message: 'Unavailable' } }, 500))
        : Promise.resolve(json({ passes, summary: passSummary }));
    }
    if (path.includes('/notifications')) {
      return Promise.resolve(json({ notifications: [], unreadCount: 0 }));
    }
    if (path.includes('/activities')) return Promise.resolve(json({ activities: [] }));
    if (path.includes('/sessions')) return Promise.resolve(json({ sessions: [] }));
    if (path.includes('/bookings')) return Promise.resolve(json({ bookings: [] }));
    if (path.includes('/waitlist')) return Promise.resolve(json({ waitlist: [] }));
    return Promise.resolve(json({}));
  });

  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderProfile(options: StubOptions = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: 0 } },
  });
  const fetchMock = stubProfile(options);
  const result = renderWithRouter(<ProfilePage />, { initialUser: member, queryClient });
  return { ...result, fetchMock };
}

function renderMemberAt(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: 0 } },
  });
  const router = createMemoryRouter(routes, { initialEntries: [path] });

  return {
    router,
    ...renderWithProviders(<RouterProvider router={router} />, {
      queryClient,
      initialUser: member,
    }),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ProfilePage', () => {
  it('renders the identity card with the member number, email and roles', async () => {
    renderProfile();

    const identity = await screen.findByTestId('profile-identity', {}, WAIT);
    expect(within(identity).getByText('Ada Lovelace')).toBeInTheDocument();
    expect(within(identity).getByText('#42')).toBeInTheDocument();
    expect(within(identity).getByText('ada@example.com')).toBeInTheDocument();
    expect(within(identity).getByText('Socio')).toBeInTheDocument();
  });

  it('summarizes available credits, active passes and the next expiry', async () => {
    renderProfile();

    const credits = await screen.findByTestId('profile-credits', {}, WAIT);
    await waitFor(() => expect(within(credits).getByText('3')).toBeInTheDocument());
    expect(within(credits).getByText('créditos disponibles')).toBeInTheDocument();
    expect(within(credits).getByText('pase activo')).toBeInTheDocument();
    expect(within(credits).getByText(/2029|2030/)).toBeInTheDocument();
  });

  it('renders the passes list and the movement timeline', async () => {
    const { fetchMock } = renderProfile();

    expect(await screen.findByText('Paquete', {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText(/3 de 5 créditos/)).toBeInTheDocument();
    expect(await screen.findByText('Créditos otorgados', {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText('+5')).toBeInTheDocument();

    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/passes/me'))).toBe(true);
    expect(
      fetchMock.mock.calls.some(([input]) => String(input).includes('/passes/me/history')),
    ).toBe(true);
  });

  it('shows the active cuota with unlimited sessions and its expiry', async () => {
    renderProfile();

    const card = await screen.findByTestId('profile-cuota', {}, WAIT);
    expect(await within(card).findByText('Al día', {}, WAIT)).toBeInTheDocument();
    expect(within(card).getByText(/sesiones ilimitadas hasta/i)).toBeInTheDocument();
  });

  it('invites the member to use credits when there is no active cuota', async () => {
    renderProfile({ activeMembership: null });

    const card = await screen.findByTestId('profile-cuota', {}, WAIT);
    expect(await within(card).findByText('Sin cuota', {}, WAIT)).toBeInTheDocument();
    expect(within(card).getByText('Usá tus créditos.')).toBeInTheDocument();
  });

  it('never labels the cuota card Membresía', async () => {
    renderProfile();

    const card = await screen.findByTestId('profile-cuota', {}, WAIT);
    expect(within(card).getByRole('heading', { name: 'Cuota' })).toBeInTheDocument();
    expect(within(card).queryByText(/Membresía/)).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Membresía' })).toBeNull();
  });

  it('shows Spanish error states when the balance cannot load', async () => {
    renderProfile({ failPasses: true });

    expect(await screen.findByText('No pudimos cargar tus pases.', {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText('No disponible.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });
});

describe('Perfil navigation', () => {
  it('navigates from the greeting pill to the Perfil tab', async () => {
    stubProfile();
    const user = userEvent.setup();

    const { router } = renderMemberAt('/member');

    await user.click(await screen.findByTestId('passes-pill', {}, WAIT));

    expect(await screen.findByRole('heading', { name: 'Perfil' }, WAIT)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/member/perfil');
    // Perfil is not a bottom-nav action; the bar simply has no selected item.
    expect(screen.queryByRole('button', { name: 'Perfil' })).toBeNull();
    expect(screen.getByRole('navigation').querySelector('.Mui-selected')).toBeNull();
    expect(await screen.findByText('Ada Lovelace', {}, WAIT)).toBeInTheDocument();
  });

  it('renders the Perfil destination inside the member shell', async () => {
    stubProfile();

    const { router } = renderMemberAt('/member/perfil');

    expect(await screen.findByRole('heading', { name: 'Perfil' }, WAIT)).toBeInTheDocument();
    expect(screen.getByRole('navigation')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/member/perfil');
    expect(screen.queryByRole('button', { name: 'Perfil' })).toBeNull();
  });
});
