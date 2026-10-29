import { ThemeProvider } from '@mui/material/styles';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
import { AuthProvider } from '../src/features/auth/context';
import type { AuthUser } from '../src/features/auth/types';
import type { CreditMovement, Pass, PassSummary } from '../src/features/passes/types';
import type { FeePayment, UserSummary } from '../src/features/users/types';
import { ApiError } from '../src/lib/api-client';
import { theme } from '../src/theme/theme';

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));

vi.mock('../src/lib/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/api-client')>();
  return { ...actual, apiFetch };
});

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
  id: 'member-1',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  avatarUrl: 'https://example.com/ada.png',
  roles: ['member'],
  status: 'active',
  memberNumber: 7,
  membership: {
    status: 'active',
    dueDate: '2026-11-30T00:00:00.000Z',
    paidAt: '2026-11-01T10:00:00.000Z',
  },
  medical: { status: 'expired', expiresAt: '2026-01-15T00:00:00.000Z' },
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

const payment: FeePayment = {
  id: 'pay-1',
  userId: 'member-1',
  amount: 5000,
  period: '2026-10',
  paidAt: '2026-10-05T12:00:00.000Z',
  note: 'Efectivo',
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

interface CapturedCalls {
  readonly grants: unknown[];
  readonly payments: unknown[];
  readonly medical: unknown[];
}

interface StubOptions {
  readonly forbidden?: boolean;
  readonly user?: UserSummary;
}

/** Member-detail stub: profile, passes, history, fee history and the mutations. */
function stubDetail({ forbidden = false, user = ada }: StubOptions = {}): CapturedCalls {
  const calls: CapturedCalls = { grants: [], payments: [], medical: [] };

  apiFetch.mockImplementation((path: string, init?: RequestInit) => {
    const url = new URL(path, 'http://localhost');
    const method = (init?.method ?? 'GET').toUpperCase();

    if (url.pathname === '/users/member-1' && method === 'GET') {
      if (forbidden) {
        return Promise.reject(new ApiError(403, 'FORBIDDEN', 'Sin permiso'));
      }
      return Promise.resolve({ user });
    }

    if (url.pathname === '/users/member-1/payments') {
      return Promise.resolve({ payments: [payment] });
    }

    if (url.pathname === '/passes/user/member-1/history') {
      return Promise.resolve({ movements });
    }

    if (url.pathname === '/passes/user/member-1') {
      return Promise.resolve({ passes: [pass], summary });
    }

    if (url.pathname === '/passes' && method === 'POST') {
      const body = JSON.parse(String(init?.body)) as {
        userId: string;
        credits: number;
        expiresAt: string;
        type?: string;
      };
      calls.grants.push(body);
      return Promise.resolve({
        pass: { ...pass, id: 'pass-new', remaining: body.credits, granted: body.credits },
      });
    }

    if (url.pathname === '/users/member-1/membership/pay' && method === 'POST') {
      calls.payments.push(JSON.parse(String(init?.body)));
      return Promise.resolve({ user });
    }

    if (url.pathname === '/users/member-1/medical' && method === 'PATCH') {
      calls.medical.push(JSON.parse(String(init?.body)));
      return Promise.resolve({ user });
    }

    return Promise.resolve({});
  });

  return calls;
}

function renderDetail() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: 0 } },
  });
  const router = createMemoryRouter(routes, {
    initialEntries: ['/staff/passes/member-1'],
  });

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

beforeEach(() => {
  apiFetch.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('member detail screen', () => {
  it('renders identity, avatar, fee history and credit movements', async () => {
    stubDetail();
    renderDetail();

    expect(await screen.findByRole('heading', { name: 'Ada Lovelace' }, WAIT)).toBeInTheDocument();
    expect(screen.getByText('#7')).toBeInTheDocument();
    expect(screen.getAllByText('Al día').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Vencido').length).toBeGreaterThan(0);

    const avatar = screen.getByTestId('member-avatar');
    expect(avatar).toHaveAttribute('data-avatar-src', 'https://example.com/ada.png');

    expect(await screen.findByText('Efectivo', {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText(/Periodo oct/)).toBeInTheDocument();
    expect(screen.getByText(/5\.000/)).toBeInTheDocument();
    expect(screen.getByText('Paquete')).toBeInTheDocument();
    expect(screen.getByText('Créditos otorgados')).toBeInTheDocument();
  });

  it('records a fee payment with an amount and a note', async () => {
    const calls = stubDetail();
    const user = userEvent.setup();
    renderDetail();

    await screen.findByRole('heading', { name: 'Ada Lovelace' }, WAIT);

    await user.click(screen.getByRole('button', { name: 'Registrar pago' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Registrar pago de Ada Lovelace',
    });

    await user.type(within(dialog).getByLabelText(/^Monto/), '5000');
    await user.type(within(dialog).getByLabelText(/^Nota/), 'Efectivo');
    await user.click(within(dialog).getByRole('button', { name: 'Registrar pago' }));

    expect(await screen.findByText('Pago de cuota registrado.', {}, WAIT)).toBeInTheDocument();
    expect(calls.payments).toEqual([{ amount: 5000, note: 'Efectivo' }]);

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Registrar pago de Ada Lovelace' })).toBeNull(),
    );
  });

  it('grants credits with a 60-day expiry and the selected type', async () => {
    const calls = stubDetail();
    const user = userEvent.setup();
    renderDetail();

    await screen.findByRole('heading', { name: 'Ada Lovelace' }, WAIT);

    await user.click(screen.getByRole('button', { name: 'Otorgar créditos' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Otorgar créditos a Ada Lovelace',
    });

    const credits = within(dialog).getByLabelText(/^Créditos/);
    await user.clear(credits);
    await user.type(credits, '5');
    await user.click(within(dialog).getByRole('button', { name: '60 días' }));
    await user.click(within(dialog).getByRole('button', { name: 'Otorgar' }));

    expect(await screen.findByText('Pases otorgados.', {}, WAIT)).toBeInTheDocument();

    expect(calls.grants).toHaveLength(1);
    const body = calls.grants[0] as {
      userId: string;
      credits: number;
      expiresAt: string;
      type: string;
    };
    expect(body.userId).toBe('member-1');
    expect(body.credits).toBe(5);
    expect(body.type).toBe('pack');
    expect(body.expiresAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it('updates the medical certificate expiry', async () => {
    const calls = stubDetail();
    const user = userEvent.setup();
    renderDetail();

    await screen.findByRole('heading', { name: 'Ada Lovelace' }, WAIT);

    await user.click(screen.getByRole('button', { name: 'Actualizar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Actualizar apto médico' });

    const date = within(dialog).getByLabelText(/Vence/);
    fireEvent.change(date, { target: { value: '2030-12-31' } });
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Apto médico actualizado.', {}, WAIT)).toBeInTheDocument();
    expect(calls.medical).toEqual([{ expiresAt: '2030-12-31T23:59:59.999Z' }]);
  });

  it('renders a forbidden state when the profile is not readable', async () => {
    stubDetail({ forbidden: true });
    renderDetail();

    expect(await screen.findByText('Acceso denegado', {}, WAIT)).toBeInTheDocument();
  });
});
