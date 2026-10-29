import { ThemeProvider } from '@mui/material/styles';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
import { AuthProvider } from '../src/features/auth/context';
import type { AuthUser } from '../src/features/auth/types';
import type { CreditMovement, Pass, PassSummary } from '../src/features/passes/types';
import type { UserSummary } from '../src/features/users/types';
import { EMPTY_PROFILE } from './utils/userProfile';
import { theme } from '../src/theme/theme';

const WAIT = { timeout: 5_000 } as const;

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
  memberNumber: 7,
  membership: {
    status: 'active',
    dueDate: '2030-01-01T00:00:00.000Z',
    paidAt: '2026-01-01T00:00:00.000Z',
  },
  medical: { status: 'valid', expiresAt: '2030-01-01T00:00:00.000Z' },
};

function makeMember(index: number): UserSummary {
  const suffix = String(index).padStart(2, '0');
  return {
    ...EMPTY_PROFILE,
    id: `member-${suffix}`,
    name: `Socio ${suffix}`,
    email: `socio${suffix}@example.com`,
    roles: ['member'],
    status: 'active',
  };
}

const socios = Array.from({ length: 24 }, (_, index) => makeMember(index + 1));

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

function makeSummary(overrides: Partial<PassSummary> = {}): PassSummary {
  return {
    availableCredits: 3,
    activePasses: 1,
    nextExpiresAt: '2030-01-01T00:00:00.000Z',
    ...overrides,
  };
}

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

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

interface StaffStubOptions {
  readonly members?: readonly UserSummary[];
  readonly passes?: readonly Pass[];
  readonly history?: readonly CreditMovement[];
}

/** Staff stub: paginated directory search, member passes, history and grants. */
function staffStub({
  members = [ada],
  passes = [makePass()],
  history = movements,
}: StaffStubOptions = {}) {
  const granted: unknown[] = [];

  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname;
    const method = (init?.method ?? 'GET').toUpperCase();

    if (path === '/api/passes' && method === 'POST') {
      const body = JSON.parse(String(init?.body)) as {
        userId: string;
        credits: number;
        expiresAt: string;
        type?: Pass['type'];
      };
      granted.push(body);
      return Promise.resolve(
        json(
          {
            pass: makePass({
              id: 'pass-new',
              userId: body.userId,
              remaining: body.credits,
              granted: body.credits,
              expiresAt: body.expiresAt,
              type: body.type ?? 'pack',
            }),
          },
          201,
        ),
      );
    }

    if (path.includes('/passes/user/')) {
      if (path.endsWith('/history')) {
        return Promise.resolve(json({ movements: history }));
      }
      return Promise.resolve(json({ passes, summary: makeSummary() }));
    }

    if (path.includes('/users')) {
      const search = url.searchParams.get('search')?.toLowerCase() ?? '';
      const page = Number(url.searchParams.get('page') ?? '1');
      const limit = Number(url.searchParams.get('limit') ?? '20');
      const matches = members.filter(
        (user) =>
          user.name.toLowerCase().includes(search) || user.email.toLowerCase().includes(search),
      );
      const slice = matches.slice((page - 1) * limit, page * limit);
      return Promise.resolve(json({ users: slice, page, limit, total: matches.length }));
    }

    if (path.includes('/activities')) return Promise.resolve(json({ activities: [] }));
    if (path.includes('/sessions')) return Promise.resolve(json({ sessions: [] }));
    return Promise.resolve(json({}));
  });

  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, granted };
}

/** jsdom has no matchMedia; the stub fakes a desktop viewport for MUI queries. */
function stubDesktopViewport() {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query.includes('min-width:1200px'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

function renderStaffPasses() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: 0 } },
  });
  const router = createMemoryRouter(routes, { initialEntries: ['/staff/passes'] });

  return {
    router,
    ...render(
      <ThemeProvider theme={theme} defaultMode="dark">
        <QueryClientProvider client={queryClient}>
          <AuthProvider initialUser={reception}>
            <RouterProvider router={router} />
          </AuthProvider>
        </QueryClientProvider>
      </ThemeProvider>,
    ),
  };
}

async function selectAda() {
  const user = userEvent.setup();
  renderStaffPasses();

  expect(await screen.findByRole('heading', { name: 'Pases' }, WAIT)).toBeInTheDocument();
  await user.type(screen.getByLabelText('Buscar un socio'), 'ada');

  const option = await screen.findByRole('button', { name: 'Seleccionar a Ada Lovelace' }, WAIT);
  await user.click(option);

  return { user };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('staff passes console', () => {
  it('lists a selected member passes and credit movements after a directory search', async () => {
    const { fetchMock } = staffStub();
    await selectAda();

    const panel = await screen.findByRole('region', { name: 'Pases de Ada Lovelace' }, WAIT);
    expect(within(panel).getByText('Paquete')).toBeInTheDocument();
    expect(within(panel).getByText(/3 de 5 créditos/)).toBeInTheDocument();
    expect(within(panel).getByText('Créditos disponibles: 3')).toBeInTheDocument();
    expect(within(panel).getByText('Pases activos: 1')).toBeInTheDocument();
    expect(within(panel).getByText('Créditos otorgados')).toBeInTheDocument();
    expect(within(panel).getByText('#7')).toBeInTheDocument();

    expect(
      fetchMock.mock.calls.some(([input]) => String(input).includes('/passes/user/member-1')),
    ).toBe(true);
  });

  it('grants a pass with credits and an expiry instant', async () => {
    const { granted } = staffStub();
    const { user } = await selectAda();

    await screen.findByRole('region', { name: 'Pases de Ada Lovelace' }, WAIT);
    await user.click(screen.getByRole('button', { name: 'Otorgar pase' }));

    const dialog = await screen.findByRole('dialog', { name: 'Otorgar pase a Ada Lovelace' }, WAIT);
    const creditsField = within(dialog).getByLabelText(/^Créditos/);
    await user.clear(creditsField);
    await user.type(creditsField, '5');

    await user.click(within(dialog).getByRole('button', { name: 'Otorgar' }));

    expect(await screen.findByText('Pase otorgado.', {}, WAIT)).toBeInTheDocument();

    expect(granted).toHaveLength(1);
    const body = granted[0] as {
      userId: string;
      credits: number;
      expiresAt: string;
      type: string;
    };
    expect(body.userId).toBe('member-1');
    expect(body.credits).toBe(5);
    expect(body.type).toBe('pack');
    expect(body.expiresAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Otorgar pase a Ada Lovelace' })).toBeNull(),
    );
  });

  it('requests ten members per page and paginates the directory', async () => {
    const { fetchMock } = staffStub({ members: socios });
    const user = userEvent.setup();
    renderStaffPasses();

    await screen.findByRole('heading', { name: 'Pases' }, WAIT);
    await user.type(screen.getByLabelText('Buscar un socio'), 'socio');

    expect(await screen.findByText('Socio 01', {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText('Socio 10')).toBeInTheDocument();
    expect(screen.queryByText('Socio 11')).toBeNull();
    expect(screen.getByText('Mostrando 1–10 de 24 socios')).toBeInTheDocument();

    const firstPageCall = fetchMock.mock.calls.find(([input]) =>
      String(input).includes('/users?search=socio'),
    );
    expect(String(firstPageCall?.[0])).toContain('limit=10');
    expect(String(firstPageCall?.[0])).toContain('page=1');

    await user.click(screen.getByRole('button', { name: 'Ir a la página 2' }));

    expect(await screen.findByText('Socio 11', {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText('Socio 20')).toBeInTheDocument();
    expect(screen.queryByText('Socio 01')).toBeNull();
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('page=2'))).toBe(true);
  });

  it('resets to the first page when the search changes', async () => {
    const { fetchMock } = staffStub({ members: [ada, ...socios] });
    const user = userEvent.setup();
    renderStaffPasses();

    await screen.findByRole('heading', { name: 'Pases' }, WAIT);
    const searchField = screen.getByLabelText('Buscar un socio');
    await user.type(searchField, 'socio');

    expect(await screen.findByText('Socio 01', {}, WAIT)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ir a la página 2' }));
    expect(await screen.findByText('Socio 11', {}, WAIT)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Limpiar búsqueda' }));
    await user.type(screen.getByLabelText('Buscar un socio'), 'ada');

    expect(await screen.findByText('Ada Lovelace', {}, WAIT)).toBeInTheDocument();

    const lastSearchCall = [...fetchMock.mock.calls]
      .reverse()
      .find(([input]) => String(input).includes('search=ada'));
    expect(String(lastSearchCall?.[0])).toContain('page=1');
    expect(screen.queryByRole('button', { name: 'Ir a la página 2' })).toBeNull();
  });

  it('opens the selected member panel in a bottom sheet on mobile', async () => {
    staffStub();
    await selectAda();

    const sheet = await screen.findByRole('dialog', { name: 'Pases de Ada Lovelace' }, WAIT);
    expect(
      within(sheet).getByRole('region', { name: 'Pases de Ada Lovelace' }),
    ).toBeInTheDocument();
  });

  it('shows the selected member panel inline on desktop', async () => {
    staffStub();
    stubDesktopViewport();
    await selectAda();

    expect(
      await screen.findByRole('region', { name: 'Pases de Ada Lovelace' }, WAIT),
    ).toBeVisible();
    expect(screen.queryByRole('dialog', { name: 'Pases de Ada Lovelace' })).toBeNull();
  });
});
