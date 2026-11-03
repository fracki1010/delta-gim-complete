import { ThemeProvider } from '@mui/material/styles';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
import { AuthProvider } from '../src/features/auth/context';
import type { AuthUser, Role } from '../src/features/auth/types';
import type { CashMovement, CashRegister, CashTotals } from '../src/features/cash/types';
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

const baseMovement: CashMovement = {
  id: 'mov-1',
  kind: 'expense',
  amount: 1000,
  concept: 'Limpieza',
  note: 'Insumos',
  happenedAt: '2026-10-07T12:00:00.000Z',
  createdBy: 'user-admin',
};

const register: CashRegister = {
  from: '2026-10-01T00:00:00.000Z',
  to: '2026-11-01T00:00:00.000Z',
  sales: [
    {
      id: 'pay-1',
      userId: 'member-1',
      userName: 'Ada Lovelace',
      amount: 5000,
      period: '2026-10',
      paidAt: '2026-10-05T12:00:00.000Z',
      method: 'cash',
      receivedBy: 'user-reception',
      note: 'Pack 8',
    },
    {
      id: 'pay-2',
      userId: 'member-2',
      userName: 'Grace Hopper',
      amount: 2500,
      period: '2026-10',
      paidAt: '2026-10-06T12:00:00.000Z',
      method: 'card',
      receivedBy: null,
      note: null,
    },
  ],
  movements: [baseMovement],
  totals: {
    count: 2,
    amount: 7500,
    sales: 7500,
    income: 0,
    expense: 1000,
    net: 6500,
    byMethod: { cash: 5000, card: 2500, transfer: 0 },
  },
};

/** Recompute the totals the way the backend does after a movement changes. */
function withTotals(next: CashRegister): CashRegister {
  const salesTotal = next.sales.reduce((sum, sale) => sum + sale.amount, 0);
  const byMethod = { cash: 0, card: 0, transfer: 0 };
  for (const sale of next.sales) {
    byMethod[sale.method] += sale.amount;
  }
  const income = next.movements
    .filter((movement) => movement.kind === 'income')
    .reduce((sum, movement) => sum + movement.amount, 0);
  const expense = next.movements
    .filter((movement) => movement.kind === 'expense')
    .reduce((sum, movement) => sum + movement.amount, 0);
  const totals: CashTotals = {
    count: next.sales.length,
    amount: salesTotal,
    sales: salesTotal,
    income,
    expense,
    net: salesTotal + income - expense,
    byMethod,
  };
  return { ...next, totals };
}

/**
 * Cash stub; records every requested path so the window can be asserted and
 * keeps a mutable register so mutations trigger a believable refetch.
 */
function stubCash(): { calls: string[] } {
  const calls: string[] = [];
  let current: CashRegister = structuredClone(register);

  apiFetch.mockImplementation((path: string, init?: RequestInit) => {
    calls.push(path);
    const url = new URL(path, 'http://localhost');
    const method = (init?.method ?? 'GET').toUpperCase();

    if (url.pathname === '/cash/movements' && method === 'POST') {
      const body = JSON.parse(String(init?.body)) as {
        kind: CashMovement['kind'];
        amount: number;
        concept: string;
        note?: string;
        happenedAt?: string;
      };
      const movement: CashMovement = {
        id: `mov-${current.movements.length + 1}`,
        kind: body.kind,
        amount: body.amount,
        concept: body.concept,
        note: body.note ?? null,
        happenedAt: body.happenedAt ?? new Date().toISOString(),
        createdBy: 'user-admin',
      };
      current = withTotals({ ...current, movements: [movement, ...current.movements] });
      return Promise.resolve({ movement });
    }

    if (url.pathname.startsWith('/cash/movements/') && method === 'DELETE') {
      const id = url.pathname.split('/').pop();
      current = withTotals({
        ...current,
        movements: current.movements.filter((movement) => movement.id !== id),
      });
      return Promise.resolve(undefined);
    }

    if (url.pathname === '/cash') {
      return Promise.resolve(current);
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
  it('renders the summary cards and the credit-package sale lines', async () => {
    stubCash();
    renderStaff('/staff/cash', 'admin');

    expect(await screen.findByRole('heading', { name: 'Caja' }, WAIT)).toBeInTheDocument();

    const totals = await screen.findByRole('region', { name: 'Totales de caja' }, WAIT);
    expect(within(totals).getByText('Ventas')).toBeInTheDocument();
    expect(within(totals).getByText('Ingresos')).toBeInTheDocument();
    expect(within(totals).getByText('Egresos')).toBeInTheDocument();
    expect(within(totals).getByText('Neto')).toBeInTheDocument();
    expect(within(totals).getAllByText(/\$.*7\.500/).length).toBeGreaterThan(0);
    expect(within(totals).getAllByText(/\$.*1\.000/).length).toBeGreaterThan(0);
    expect(within(totals).getByText('2 ventas')).toBeInTheDocument();

    expect(await screen.findByText('Ada Lovelace', {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText('Grace Hopper')).toBeInTheDocument();
    expect(screen.getAllByText(/Periodo oct/)).toHaveLength(2);
  });

  it('breaks the sales down by payment method', async () => {
    stubCash();
    renderStaff('/staff/cash', 'admin');

    const breakdown = await screen.findByRole(
      'region',
      { name: 'Desglose por método de pago' },
      WAIT,
    );

    expect(within(breakdown).getByText('Efectivo')).toBeInTheDocument();
    expect(within(breakdown).getByText('Tarjeta')).toBeInTheDocument();
    expect(within(breakdown).getByText('Transferencia')).toBeInTheDocument();
    expect(within(breakdown).getByText(/\$.*5\.000/)).toBeInTheDocument();
    expect(within(breakdown).getByText(/\$.*2\.500/)).toBeInTheDocument();
  });

  it('shows credit-package sales with amount, note, method and actor', async () => {
    stubCash();
    renderStaff('/staff/cash', 'admin');

    const ada = await screen.findByText('Ada Lovelace', {}, WAIT);
    const grace = screen.getByText('Grace Hopper');
    const adaRow = ada.closest('li') as HTMLElement;
    const graceRow = grace.closest('li') as HTMLElement;

    expect(within(adaRow).getByText('Paquete')).toBeInTheDocument();
    expect(within(adaRow).getByText('Efectivo')).toBeInTheDocument();
    expect(within(adaRow).getByText('Pack 8')).toBeInTheDocument();
    expect(within(adaRow).getByText('Cobrado por user-reception')).toBeInTheDocument();
    expect(within(graceRow).getByText('Tarjeta')).toBeInTheDocument();
    expect(within(graceRow).queryByText(/Cobrado por/)).toBeNull();

    expect(screen.queryByRole('region', { name: 'Desglose por concepto' })).toBeNull();
    expect(screen.queryByText('Cuota')).toBeNull();
  });

  it('adds an expense movement and refreshes the net', async () => {
    stubCash();
    const user = userEvent.setup();
    renderStaff('/staff/cash', 'admin');

    await screen.findByRole('heading', { name: 'Caja' }, WAIT);
    const totals = await screen.findByRole('region', { name: 'Totales de caja' }, WAIT);
    expect(within(totals).getAllByText(/\$.*6\.500/).length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: 'Agregar movimiento' }));
    const dialog = await screen.findByRole('dialog', { name: 'Agregar movimiento' });

    await user.click(within(dialog).getByRole('button', { name: 'Egreso' }));
    await user.type(within(dialog).getByLabelText(/^Monto/), '1000');
    await user.type(within(dialog).getByLabelText(/^Concepto/), 'Limpieza');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Movimiento agregado.', {}, WAIT)).toBeInTheDocument();

    await waitFor(() => {
      const refreshed = screen.getByRole('region', { name: 'Totales de caja' });
      expect(within(refreshed).getAllByText(/\$.*5\.500/).length).toBeGreaterThan(0);
    });

    expect(screen.getAllByText('Limpieza').length).toBeGreaterThan(0);
  });

  it('deletes a manual movement and refreshes the register', async () => {
    stubCash();
    const user = userEvent.setup();
    renderStaff('/staff/cash', 'admin');

    await screen.findByText('Limpieza', {}, WAIT);
    await user.click(screen.getByRole('button', { name: 'Eliminar Limpieza' }));

    const dialog = await screen.findByRole('dialog', { name: 'Eliminar movimiento' });
    await user.click(within(dialog).getByRole('button', { name: 'Eliminar' }));

    expect(await screen.findByText('Movimiento eliminado.', {}, WAIT)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.queryByText('Limpieza')).toBeNull();
      expect(screen.queryByRole('dialog', { name: 'Eliminar movimiento' })).toBeNull();
    });

    const totals = await screen.findByRole('region', { name: 'Totales de caja' }, WAIT);
    expect(within(totals).getAllByText(/\$.*7\.500/).length).toBeGreaterThan(0);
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

    await screen.findByRole('heading', { name: 'Clientes' }, WAIT);

    const navigation = await screen.findByRole('navigation', {
      name: 'Destinos del personal',
    });
    expect(within(navigation).queryByRole('link', { name: 'Caja' })).toBeNull();
  });
});
