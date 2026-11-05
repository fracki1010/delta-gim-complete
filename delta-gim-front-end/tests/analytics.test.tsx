import { ThemeProvider } from '@mui/material/styles';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
import { AuthProvider } from '../src/features/auth/context';
import type { AuthUser } from '../src/features/auth/types';
import type { AnalyticsOverview } from '../src/features/analytics/types';
import { theme } from '../src/theme/theme';

const WAIT = { timeout: 5_000 } as const;

const admin: AuthUser = {
  id: 'user-admin',
  email: 'boss@example.com',
  displayName: 'Boss',
  avatarUrl: null,
  roles: ['admin'],
  tenantId: 'tenant-1',
  status: 'active',
};

function makeOverview(overrides: Partial<AnalyticsOverview> = {}): AnalyticsOverview {
  return {
    range: { from: '2026-01-01T00:00:00.000Z', to: '2026-01-31T00:00:00.000Z' },
    bookings: { total: 42, cancelled: 4, attended: 30, noShow: 2 },
    capacity: { totalSeats: 100, bookedSeats: 75, occupancyRate: 0.75 },
    attendanceRate: 30 / 32,
    members: { active: 120, total: 150, new: 9 },
    credits: { granted: 40, consumed: 25 },
    revenue: {
      salesCount: 10,
      salesAmount: 150_000,
      byMethod: { cash: 100_000, card: 40_000, transfer: 10_000 },
      income: 5_000,
      expense: 2_000,
      net: 153_000,
    },
    topActivities: [
      { activityId: 'activity-cross', name: 'CrossFit', bookings: 30 },
      { activityId: 'activity-yoga', name: 'Yoga', bookings: 12 },
    ],
    upcoming: [
      {
        sessionId: 'session-1',
        activityName: 'CrossFit',
        startsAt: '2030-01-01T10:00:00.000Z',
        bookedCount: 8,
        capacity: 10,
        occupancyRate: 0.8,
      },
    ],
    ...overrides,
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** Stub the overview endpoint and record the requested windows. */
function stubAnalytics(overview: AnalyticsOverview = makeOverview()) {
  const windows: { from: string; to: string }[] = [];

  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost');

    if (url.pathname === '/api/analytics/overview') {
      const from = url.searchParams.get('from') ?? '';
      const to = url.searchParams.get('to') ?? '';
      windows.push({ from, to });
      return Promise.resolve(json(overview));
    }

    return Promise.resolve(json({}));
  });

  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, windows };
}

function renderAnalytics() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: 0 } },
  });
  const router = createMemoryRouter(routes, { initialEntries: ['/staff/analytics'] });

  return render(
    <ThemeProvider theme={theme} defaultMode="dark">
      <QueryClientProvider client={queryClient}>
        <AuthProvider initialUser={admin}>
          <RouterProvider router={router} />
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('admin analytics dashboard', () => {
  it('renders the KPI cards, top activities and upcoming classes', async () => {
    const { windows } = stubAnalytics();
    renderAnalytics();

    expect(await screen.findByRole('heading', { name: 'Analítica' }, WAIT)).toBeInTheDocument();
    expect(await screen.findByText('40 / 25', {}, WAIT)).toBeInTheDocument();

    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByText('75%')).toBeInTheDocument();
    expect(screen.getByText('94%')).toBeInTheDocument();
    expect(screen.getByText('120')).toBeInTheDocument();
    expect(screen.getByText('40 / 25')).toBeInTheDocument();

    const table = await screen.findByRole('table', { name: 'Top actividades' }, WAIT);
    expect(within(table).getByText('CrossFit')).toBeInTheDocument();
    expect(within(table).getByText('30')).toBeInTheDocument();
    expect(within(table).getByText('Yoga')).toBeInTheDocument();

    expect(screen.getByRole('progressbar', { name: 'Ocupación de CrossFit' })).toBeInTheDocument();
    expect(screen.getByText('8 de 10 lugares reservados')).toBeInTheDocument();
    expect(screen.getByText('Próximas clases')).toBeInTheDocument();

    expect(windows).toHaveLength(1);
  });

  it('renders the revenue and new-member KPI cards', async () => {
    stubAnalytics();
    renderAnalytics();

    expect(await screen.findByText('Ventas del período', {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText('Ticket promedio')).toBeInTheDocument();
    expect(screen.getByText('Ingresos netos')).toBeInTheDocument();
    expect(screen.getByText('Nuevos socios')).toBeInTheDocument();

    expect(screen.getByText(/\$\s*150\.000/)).toBeInTheDocument();
    expect(screen.getByText(/\$\s*15\.000/)).toBeInTheDocument();
    expect(screen.getByText(/\$\s*153\.000/)).toBeInTheDocument();
    expect(screen.getByText('10 ventas')).toBeInTheDocument();
    expect(screen.getByText('ventas + ingresos − egresos')).toBeInTheDocument();
    expect(screen.getByText('9')).toBeInTheDocument();
  });

  it('refetches with the shorter window when a preset is selected', async () => {
    const { windows } = stubAnalytics();
    const user = userEvent.setup();
    renderAnalytics();

    expect(await screen.findByText('40 / 25', {}, WAIT)).toBeInTheDocument();
    const initialFrom = Date.parse(windows[0]?.from ?? '');

    await user.click(screen.getByRole('button', { name: 'Últimos 7 días' }));

    await waitFor(() => expect(windows.length).toBeGreaterThan(1), WAIT);
    const nextFrom = Date.parse(windows.at(-1)?.from ?? '');
    expect(nextFrom).toBeGreaterThan(initialFrom);
  });

  it('shows an empty state when there are no activities or upcoming classes', async () => {
    stubAnalytics(
      makeOverview({
        topActivities: [],
        upcoming: [],
        bookings: { total: 0, cancelled: 0, attended: 0, noShow: 0 },
      }),
    );
    renderAnalytics();

    expect(await screen.findByText('40 / 25', {}, WAIT)).toBeInTheDocument();
    expect(
      await screen.findByText('No hay reservas en este período.', {}, WAIT),
    ).toBeInTheDocument();
    expect(screen.getByText('No hay clases programadas próximamente.')).toBeInTheDocument();
  });

  it('renders the forbidden state instead of metrics on a 403', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(json({ error: { code: 'FORBIDDEN', message: 'Missing role' } }, 403)),
    );
    renderAnalytics();

    expect(await screen.findByText('Acceso denegado', {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Top actividades' })).toBeNull();
  });
});
