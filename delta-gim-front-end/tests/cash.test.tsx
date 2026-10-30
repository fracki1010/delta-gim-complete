import { ThemeProvider } from '@mui/material/styles';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
import { AuthProvider } from '../src/features/auth/context';
import type { AuthUser, Role } from '../src/features/auth/types';
import type { CashRegister } from '../src/features/cash/types';
import { theme } from '../src/theme/theme';

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));

vi.mock('../src/lib/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/api-client')>();
  return { ...actual, apiFetch };
});

const WAIT = { timeout: 5_000 } as const;

function staffUser(role: Role): AuthUser {
  return {
    id: `user-${role}`,
    email: `${role}@example.com`,
    displayName: role,
    avatarUrl: null,
    roles: [role],
    tenantId: 'tenant-1',
    status: 'active',
  };
}

const register: CashRegister = {
  from: '2026-10-01T00:00:00.000Z',
  to: '2026-11-01T00:00:00.000Z',
  payments: [
    {
      id: 'pay-1',
      userId: 'member-1',
      userName: 'Ada Lovelace',
      concept: 'cuota',
      amount: 5000,
      period: '2026-10',
      paidAt: '2026-10-05T12:00:00.000Z',
    },
    {
      id: 'pay-2',
      userId: 'member-2',
      userName: 'Grace Hopper',
      concept: 'credits',
      amount: 2500,
      period: '2026-10',
      paidAt: '2026-10-06T12:00:00.000Z',
    },
  ],
  totals: { count: 2, amount: 7500 },
  byConcept: {
    cuota: { count: 1, amount: 5000 },
    credits: { count: 1, amount: 2500 },
  },
};

/** Cash stub; records every requested path so the window can be asserted. */
function stubCash(): { calls: string[] } {
  const calls: string[] = [];

  apiFetch.mockImplementation((path: string) => {
    calls.push(path);
    const url = new URL(path, 'http://localhost');

    if (url.pathname === '/cash') {
      return Promise.resolve(register);
    }
    if (url.pathname === '/users') {
      return Promise.resolve({ users: [], page: 1, limit: 10, total: 0 });
    }
    return Promise.resolve({});
  });

  return { calls };
}

function renderStaff(path: string, role: Role) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: 0 } },
  });
  const router = createMemoryRouter(routes, { initialEntries: [path] });

  return {
    router,
    ...render(
      <ThemeProvider theme={theme} defaultMode="dark">
        <QueryClientProvider client={queryClient}>
          <AuthProvider initialUser={staffUser(role)}>
            <RouterProvider router={router} />
          </AuthProvider>
        </QueryClientProvider>
      </ThemeProvider>,
    ),
  };
}

beforeEach(() => {
  apiFetch.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('admin cash register', () => {
  it('renders the totals card and the payment lines', async () => {
    stubCash();
    renderStaff('/staff/cash', 'admin');

    expect(await screen.findByRole('heading', { name: 'Caja' }, WAIT)).toBeInTheDocument();

    const totals = await screen.findByRole('region', { name: 'Totales de caja' }, WAIT);
    expect(within(totals).getByText(/7\.500/)).toBeInTheDocument();
    expect(within(totals).getByText('2')).toBeInTheDocument();

    expect(await screen.findByText('Ada Lovelace', {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText('Grace Hopper')).toBeInTheDocument();
    expect(screen.getAllByText(/5\.000/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Periodo oct/)).toHaveLength(2);
  });

  it('shows the concept on every line and the by-concept breakdown', async () => {
    stubCash();
    renderStaff('/staff/cash', 'admin');

    const ada = await screen.findByText('Ada Lovelace', {}, WAIT);
    const grace = screen.getByText('Grace Hopper');
    expect(within(ada.closest('li') as HTMLElement).getByText('Cuota')).toBeInTheDocument();
    expect(within(grace.closest('li') as HTMLElement).getByText('Créditos')).toBeInTheDocument();

    const split = await screen.findByRole('region', { name: 'Desglose por concepto' }, WAIT);
    expect(within(split).getByText('Cuota')).toBeInTheDocument();
    expect(within(split).getByText('Créditos')).toBeInTheDocument();
    expect(within(split).getByText(/5\.000/)).toBeInTheDocument();
    expect(within(split).getByText(/2\.500/)).toBeInTheDocument();
    expect(within(split).getAllByText('1 cobro')).toHaveLength(2);
  });

  it('requests a new window when a date preset changes', async () => {
    const { calls } = stubCash();
    const user = userEvent.setup();
    renderStaff('/staff/cash', 'admin');

    await screen.findByRole('heading', { name: 'Caja' }, WAIT);
    await waitFor(() => expect(calls.some((path) => path.startsWith('/cash?'))).toBe(true));

    await user.click(screen.getByRole('button', { name: 'Mes anterior' }));

    await waitFor(() =>
      expect(calls.filter((path) => path.startsWith('/cash?')).length).toBeGreaterThan(1),
    );

    const lastCashCall = [...calls].reverse().find((path) => path.startsWith('/cash?'));
    const url = new URL(String(lastCashCall), 'http://localhost');
    expect(url.searchParams.get('from')).toBeTruthy();
    expect(url.searchParams.get('to')).toBeTruthy();
  });

  it('shows the Caja destination to admins', async () => {
    stubCash();
    renderStaff('/staff/cash', 'admin');

    const navigation = await screen.findByRole('navigation', {
      name: 'Destinos del personal',
    });
    expect(within(navigation).getByRole('link', { name: 'Caja' })).toBeInTheDocument();
  });

  it('hides the Caja destination from reception', async () => {
    stubCash();
    renderStaff('/staff/passes', 'reception');

    await screen.findByRole('heading', { name: 'Pases' }, WAIT);

    const navigation = await screen.findByRole('navigation', {
      name: 'Destinos del personal',
    });
    expect(within(navigation).queryByRole('link', { name: 'Caja' })).toBeNull();
  });
});
