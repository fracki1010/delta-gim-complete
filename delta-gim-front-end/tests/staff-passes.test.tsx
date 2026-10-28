import { ThemeProvider } from '@mui/material/styles';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
import { AuthProvider } from '../src/features/auth/context';
import type { AuthUser } from '../src/features/auth/types';
import type { Pass, PassSummary } from '../src/features/passes/types';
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

function makeSummary(overrides: Partial<PassSummary> = {}): PassSummary {
  return {
    availableCredits: 3,
    activePasses: 1,
    nextExpiresAt: '2030-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** Staff stub: directory search, member passes and the grant mutation. */
function staffStub(passes: readonly Pass[] = [makePass()]) {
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
      return Promise.resolve(json({ passes, summary: makeSummary() }));
    }

    if (path.includes('/users')) {
      const search = url.searchParams.get('search')?.toLowerCase() ?? '';
      const matches = [ada].filter(
        (user) =>
          user.name.toLowerCase().includes(search) || user.email.toLowerCase().includes(search),
      );
      return Promise.resolve(json({ users: matches }));
    }

    if (path.includes('/activities')) return Promise.resolve(json({ activities: [] }));
    if (path.includes('/sessions')) return Promise.resolve(json({ sessions: [] }));
    return Promise.resolve(json({}));
  });

  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, granted };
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

  expect(await screen.findByText('Ada Lovelace', {}, WAIT)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Seleccionar' }));

  return { user };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('staff passes console', () => {
  it('lists a selected member passes after a directory search', async () => {
    const { fetchMock } = staffStub();
    await selectAda();

    const panel = await screen.findByRole('region', { name: 'Pases de Ada Lovelace' }, WAIT);
    expect(within(panel).getByText('Paquete')).toBeInTheDocument();
    expect(within(panel).getByText(/3 de 5 créditos/)).toBeInTheDocument();
    expect(within(panel).getByText('Créditos disponibles: 3')).toBeInTheDocument();
    expect(within(panel).getByText('Pases activos: 1')).toBeInTheDocument();

    expect(
      fetchMock.mock.calls.some(([input]) => String(input).includes('/passes/user/member-1')),
    ).toBe(true);
  });

  it('grants a pass with credits and an expiry instant', async () => {
    const { granted } = staffStub();
    const { user } = await selectAda();

    await screen.findByRole('region', { name: 'Pases de Ada Lovelace' }, WAIT);
    await user.click(screen.getByRole('button', { name: 'Otorgar pase' }));

    const dialog = await screen.findByRole('dialog', {}, WAIT);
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

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
