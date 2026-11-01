import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
import type { AuthUser } from '../src/features/auth/types';
import type { CreditMovement, Pass, PassSummary } from '../src/features/passes/types';
import { ProfilePage } from '../src/features/profile/pages/ProfilePage';
import type { MyHealth } from '../src/features/users/types';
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
  creditKind: 'general',
  expiresAt: '2030-01-01T00:00:00.000Z',
  grantedBy: 'user-reception',
  active: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const summary: PassSummary = {
  availableCredits: 3,
  generalCredits: 3,
  personalCredits: 0,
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

const myHealth: MyHealth = {
  healthRecord: {
    conditions: ['asthma'],
    allergies: 'Penicillin',
    restrictions: 'No high-impact classes',
    emergencyContact: { name: 'Jane Runner', relationship: 'Madre', phone: '+54 11 5555 1234' },
    declaredBy: 'user-reception',
    declaredAt: '2026-02-01T10:00:00.000Z',
  },
  healthSummary: { alert: true, conditions: ['asthma'], allergies: true, restrictions: true },
  medical: { status: 'valid', expiresAt: '2030-01-01T00:00:00.000Z' },
};

const noHealth: MyHealth = {
  healthRecord: null,
  healthSummary: { alert: false, conditions: [], allergies: false, restrictions: false },
  medical: { status: 'none', expiresAt: null },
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
  readonly health?: MyHealth;
  readonly failPasses?: boolean;
}

/** Stub the profile reads; every other member endpoint answers empty. */
function stubProfile({
  passes = [pass],
  summary: passSummary = summary,
  history = movements,
  health = myHealth,
  failPasses = false,
}: StubOptions = {}) {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname;

    if (path.endsWith('/users/me/health')) return Promise.resolve(json(health));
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
    await waitFor(() =>
      expect(within(credits).getByText('créditos disponibles')).toBeInTheDocument(),
    );
    expect(within(credits).getByText('pase activo')).toBeInTheDocument();
    expect(within(credits).getByText(/2029|2030/)).toBeInTheDocument();
  });

  it('shows one tinted tile per credit family', async () => {
    renderProfile({
      summary: {
        availableCredits: 5,
        generalCredits: 3,
        personalCredits: 2,
        activePasses: 1,
        nextExpiresAt: '2030-01-01T00:00:00.000Z',
      },
    });

    const general = await screen.findByTestId('profile-credit-general', {}, WAIT);
    const credits = screen.getByTestId('profile-credits');

    expect(within(general).getByText('Generales')).toBeInTheDocument();
    expect(within(general).getByText('3')).toBeInTheDocument();
    expect(within(general).getByText('Para clases grupales')).toBeInTheDocument();

    const personal = within(credits).getByTestId('profile-credit-personal');
    expect(within(personal).getByText('Personalizados')).toBeInTheDocument();
    expect(within(personal).getByText('2')).toBeInTheDocument();
    expect(within(personal).getByText('Para clases personalizadas')).toBeInTheDocument();

    expect(within(credits).getByText('5')).toBeInTheDocument();
    expect(within(credits).getByText('créditos disponibles')).toBeInTheDocument();
  });

  it('labels each pass row with its credit family', async () => {
    renderProfile({
      passes: [pass, { ...pass, id: 'pass-2', remaining: 2, granted: 2, creditKind: 'personal' }],
    });

    expect(await screen.findAllByText('Paquete', {}, WAIT)).toHaveLength(2);
    expect(screen.getByText('General')).toBeInTheDocument();
    expect(screen.getByText('Personalizado')).toBeInTheDocument();
  });

  it('renders the passes list and the movement timeline', async () => {
    const { fetchMock } = renderProfile();

    expect(await screen.findByText('Paquete', {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText('General')).toBeInTheDocument();
    expect(screen.getByText(/3 de 5 créditos/)).toBeInTheDocument();
    expect(await screen.findByText('Créditos otorgados', {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText('+5')).toBeInTheDocument();

    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/passes/me'))).toBe(true);
    expect(
      fetchMock.mock.calls.some(([input]) => String(input).includes('/passes/me/history')),
    ).toBe(true);
  });

  it('shows credits only, without a cuota or membership card', async () => {
    renderProfile();

    await screen.findByTestId('profile-credits', {}, WAIT);
    expect(screen.queryByTestId('profile-cuota')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Cuota' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Membresía' })).toBeNull();
    expect(screen.queryByText(/sesiones ilimitadas/i)).toBeNull();
  });

  it('renders the read-only medical record card', async () => {
    renderProfile();

    const ficha = await screen.findByTestId('profile-health', {}, WAIT);
    expect(await within(ficha).findByText('Apto: Vigente', {}, WAIT)).toBeInTheDocument();
    expect(within(ficha).getByText('Con alertas médicas')).toBeInTheDocument();
    expect(within(ficha).getByText('Asma')).toBeInTheDocument();
    expect(within(ficha).getByText('Jane Runner · Madre')).toBeInTheDocument();
    expect(within(ficha).getByText('+54 11 5555 1234')).toBeInTheDocument();
    expect(within(ficha).getByText('No high-impact classes')).toBeInTheDocument();
  });

  it('shows the empty state when the administration has not loaded the record', async () => {
    renderProfile({ health: noHealth });

    const ficha = await screen.findByTestId('profile-health', {}, WAIT);
    expect(
      await within(ficha).findByText(
        'La administración todavía no cargó tu ficha médica.',
        {},
        WAIT,
      ),
    ).toBeInTheDocument();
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
