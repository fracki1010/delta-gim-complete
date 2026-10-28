import { ThemeProvider } from '@mui/material/styles';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
import type { Activity } from '../src/features/activities/types';
import { AuthProvider } from '../src/features/auth/context';
import type { AuthUser } from '../src/features/auth/types';
import type { Booking } from '../src/features/bookings/types';
import type { Session } from '../src/features/sessions/types';
import type { WaitlistEntry } from '../src/features/waitlist/types';
import { theme } from '../src/theme/theme';

const WAIT = { timeout: 5_000 } as const;

const coach: AuthUser = {
  id: 'coach-1',
  email: 'coach@example.com',
  displayName: 'Coach',
  avatarUrl: null,
  roles: ['coach'],
  tenantId: 'tenant-1',
  status: 'active',
};

function makeActivity(overrides: Partial<Activity> = {}): Activity {
  return {
    id: 'activity-1',
    tenantId: 'tenant-1',
    name: 'Pilates',
    category: 'other',
    durationMinutes: 45,
    defaultCapacity: 12,
    defaultCoachId: null,
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    id: 'session-1',
    tenantId: 'tenant-1',
    activityId: 'activity-1',
    coachId: 'coach-1',
    coach: { id: 'coach-1', name: 'Coach Ana', avatarUrl: null },
    startAt: '2026-10-21T10:00:00.000Z',
    endAt: '2026-10-21T11:00:00.000Z',
    timezone: 'UTC',
    capacity: 12,
    bookedCount: 1,
    availableSpots: 11,
    waitingCount: 0,
    status: 'scheduled',
    source: 'manual',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeBooking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: 'booking-1',
    tenantId: 'tenant-1',
    sessionId: 'session-1',
    userId: 'member-1',
    status: 'booked',
    bookedAt: '2026-10-20T10:00:00.000Z',
    member: { id: 'member-1', name: 'Ada Lovelace', email: 'ada@example.com' },
    createdAt: '2026-10-20T10:00:00.000Z',
    updatedAt: '2026-10-20T10:00:00.000Z',
    ...overrides,
  };
}

function makeWaitlistEntry(overrides: Partial<WaitlistEntry> = {}): WaitlistEntry {
  return {
    id: 'waitlist-1',
    tenantId: 'tenant-1',
    sessionId: 'session-1',
    userId: 'member-2',
    status: 'waiting',
    joinedAt: '2026-10-20T11:00:00.000Z',
    position: 1,
    member: { id: 'member-2', name: 'Grace Hopper', email: 'grace@example.com' },
    createdAt: '2026-10-20T11:00:00.000Z',
    updatedAt: '2026-10-20T11:00:00.000Z',
    ...overrides,
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

interface StubOptions {
  readonly sessions?: readonly Session[];
  readonly roster?: readonly Booking[];
  readonly waitlist?: readonly WaitlistEntry[];
  readonly attendanceFails?: boolean;
}

function stubConsoles({
  sessions = [makeSession()],
  roster = [makeBooking()],
  waitlist = [makeWaitlistEntry()],
  attendanceFails = false,
}: StubOptions = {}) {
  const state = { roster: [...roster] };

  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname;
    const method = (init?.method ?? 'GET').toUpperCase();

    if (path.endsWith('/attendance') && method === 'PATCH') {
      if (attendanceFails) {
        return Promise.resolve(
          json(
            { error: { code: 'SESSION_NOT_STARTED', message: 'Session has not started yet' } },
            409,
          ),
        );
      }
      const body = JSON.parse(String(init?.body)) as { status: Booking['status'] };
      const bookingId = path.split('/').at(-2);
      state.roster = state.roster.map((booking) =>
        booking.id === bookingId
          ? { ...booking, status: body.status, attendedAt: new Date().toISOString() }
          : booking,
      );
      const updated = state.roster.find((booking) => booking.id === bookingId);
      return Promise.resolve(json({ booking: { ...updated, member: null } }));
    }

    if (path.includes('/bookings') && method === 'GET') {
      return Promise.resolve(json({ bookings: state.roster }));
    }

    if (path.includes('/waitlist') && method === 'GET') {
      return Promise.resolve(json({ waitlist }));
    }

    if (path.includes('/activities')) {
      return Promise.resolve(json({ activities: [makeActivity()] }));
    }

    if (path.includes('/sessions') && method === 'GET') {
      const includeCancelled = url.searchParams.get('includeCancelled') === 'true';
      return Promise.resolve(
        json({
          sessions: includeCancelled
            ? sessions
            : sessions.filter((session) => session.status === 'scheduled'),
        }),
      );
    }

    return Promise.resolve(json({}));
  });

  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, state };
}

function renderCoach() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: 0 } },
  });
  const router = createMemoryRouter(routes, { initialEntries: ['/staff/my-sessions'] });

  return render(
    <ThemeProvider theme={theme} defaultMode="dark">
      <QueryClientProvider client={queryClient}>
        <AuthProvider initialUser={coach}>
          <RouterProvider router={router} />
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('coach console', () => {
  it('lists only assigned sessions and treats cancelled rows as opt-in', async () => {
    const { fetchMock } = stubConsoles({
      sessions: [
        makeSession(),
        makeSession({
          id: 'session-2',
          activityId: 'activity-2',
          status: 'cancelled',
          cancelledAt: '2026-10-20T00:00:00.000Z',
        }),
      ],
    });
    const user = userEvent.setup();
    renderCoach();

    expect(await screen.findByText('Pilates', {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByText('Actividad sin nombre')).toBeNull();

    const sessionCall = fetchMock.mock.calls.find(([input]) =>
      String(input).includes('/sessions?'),
    );
    expect(String(sessionCall?.[0])).toContain('coachId=coach-1');

    await user.click(screen.getByRole('switch', { name: 'Mostrar canceladas' }));

    expect(await screen.findByText('Actividad sin nombre', {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText('Cancelada')).toBeInTheDocument();
  });

  it('shows an explicit empty state when the coach has no sessions', async () => {
    stubConsoles({ sessions: [] });
    renderCoach();

    expect(
      await screen.findByText('No hay sesiones asignadas en este rango.', {}, WAIT),
    ).toBeInTheDocument();
    expect(screen.queryByText('Acceso denegado')).toBeNull();
  });

  it('opens the roster with member identity and the FIFO waitlist', async () => {
    stubConsoles();
    const user = userEvent.setup();
    renderCoach();

    await user.click(await screen.findByRole('button', { name: 'Inscriptos' }, WAIT));

    const roster = await screen.findByRole('region', { name: 'Inscriptos de la sesión' }, WAIT);
    expect(within(roster).getByText('Ada Lovelace')).toBeInTheDocument();
    expect(within(roster).getByText('ada@example.com')).toBeInTheDocument();
    expect(within(roster).getByText('1 reservado')).toBeInTheDocument();

    const waitlist = screen.getByRole('region', { name: 'Lista de espera de la sesión' });
    expect(within(waitlist).getByText('Grace Hopper')).toBeInTheDocument();
    expect(within(waitlist).getByText('#1')).toBeInTheDocument();
  });

  it('checks a member in optimistically and confirms the change', async () => {
    const { fetchMock } = stubConsoles();
    const user = userEvent.setup();
    renderCoach();

    await user.click(await screen.findByRole('button', { name: 'Inscriptos' }, WAIT));
    const roster = await screen.findByRole('region', { name: 'Inscriptos de la sesión' }, WAIT);
    await user.click(within(roster).getByRole('button', { name: 'Check-in' }));

    expect(await screen.findByText('Ingreso registrado.', {}, WAIT)).toBeInTheDocument();
    expect(await within(roster).findByText('Asistió', {}, WAIT)).toBeInTheDocument();

    const attendanceCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(String(attendanceCall?.[0])).toContain(
      '/sessions/session-1/bookings/booking-1/attendance',
    );
    expect(JSON.parse(String(attendanceCall?.[1]?.body))).toEqual({ status: 'attended' });
  });

  it('marks a member as no-show and confirms the change', async () => {
    const { fetchMock } = stubConsoles();
    const user = userEvent.setup();
    renderCoach();

    await user.click(await screen.findByRole('button', { name: 'Inscriptos' }, WAIT));
    const roster = await screen.findByRole('region', { name: 'Inscriptos de la sesión' }, WAIT);
    await user.click(within(roster).getByRole('button', { name: 'Ausente' }));

    expect(await screen.findByText('Socio marcado como ausente.', {}, WAIT)).toBeInTheDocument();
    expect(await within(roster).findByText('No asistió', {}, WAIT)).toBeInTheDocument();

    const attendanceCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(JSON.parse(String(attendanceCall?.[1]?.body))).toEqual({ status: 'no_show' });
  });

  it('surfaces the window rejection and keeps the booking unchanged', async () => {
    stubConsoles({ attendanceFails: true });
    const user = userEvent.setup();
    renderCoach();

    await user.click(await screen.findByRole('button', { name: 'Inscriptos' }, WAIT));
    const roster = await screen.findByRole('region', { name: 'Inscriptos de la sesión' }, WAIT);
    await user.click(within(roster).getByRole('button', { name: 'Check-in' }));

    expect(
      await screen.findByText(/La asistencia aún no está abierta/, {}, WAIT),
    ).toBeInTheDocument();

    const rosterAfter = await screen.findByRole(
      'region',
      { name: 'Inscriptos de la sesión' },
      WAIT,
    );
    expect(within(rosterAfter).getByText('Reservada')).toBeInTheDocument();
    expect(within(rosterAfter).queryByText('Asistió')).toBeNull();
  });

  it('renders a forbidden state instead of the agenda on a 403', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(json({ error: { code: 'FORBIDDEN', message: 'Missing role' } }, 403)),
    );
    renderCoach();

    expect(await screen.findByText('Acceso denegado', {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
