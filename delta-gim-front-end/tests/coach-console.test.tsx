import { ThemeProvider } from '@mui/material/styles';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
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
    creditCost: null,
    creditKind: 'general',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

/** A class already running, so attendance stays inside the check-in window. */
function makeSession(overrides: Partial<Session> = {}): Session {
  const start = Date.now() - 15 * 60 * 1000;
  return {
    id: 'session-1',
    tenantId: 'tenant-1',
    activityId: 'activity-1',
    coachId: 'coach-1',
    coach: { id: 'coach-1', name: 'Coach Ana', avatarUrl: null },
    startAt: new Date(start).toISOString(),
    endAt: new Date(start + 60 * 60 * 1000).toISOString(),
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

/** A scheduled class that is still ahead of the clock, for panel selection. */
function upcomingSession(overrides: Partial<Session> = {}): Session {
  const start = Date.now() + 60 * 60 * 1000;
  return makeSession({
    startAt: new Date(start).toISOString(),
    endAt: new Date(start + 60 * 60 * 1000).toISOString(),
    ...overrides,
  });
}

function makeBooking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: 'booking-1',
    tenantId: 'tenant-1',
    sessionId: 'session-1',
    userId: 'member-1',
    status: 'booked',
    bookedAt: '2026-10-20T10:00:00.000Z',
    creditsUsed: 1,
    member: { id: 'member-1', name: 'Ada Lovelace', email: 'ada@example.com' },
    medicalAlert: false,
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
  readonly activities?: readonly Activity[];
  readonly attendanceFails?: boolean;
}

function stubConsoles({
  sessions = [makeSession()],
  roster = [makeBooking()],
  waitlist = [makeWaitlistEntry()],
  activities = [makeActivity()],
  attendanceFails = false,
}: StubOptions = {}) {
  const state = { roster: [...roster] };

  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname;
    const method = (init?.method ?? 'GET').toUpperCase();

    if (path.includes('/bookings/') && method === 'DELETE') {
      const bookingId = path.split('/').at(-1);
      state.roster = state.roster.filter((booking) => booking.id !== bookingId);
      return Promise.resolve(new Response(null, { status: 204 }));
    }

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
      return Promise.resolve(json({ activities }));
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

/** Reports a desktop viewport for MUI breakpoints; jsdom has no matchMedia. */
function stubDesktopViewport() {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query.includes('min-width:900px'),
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
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('renders the agenda as cards with KPIs for sessions, bookings and free seats', async () => {
    stubConsoles({
      sessions: [
        makeSession({ id: 'session-1', bookedCount: 3, availableSpots: 9 }),
        makeSession({
          id: 'session-2',
          startAt: '2026-10-21T12:00:00.000Z',
          endAt: '2026-10-21T13:00:00.000Z',
          bookedCount: 2,
          availableSpots: 10,
        }),
      ],
    });
    renderCoach();

    expect(await screen.findAllByRole('article', {}, WAIT)).toHaveLength(2);
    expect(screen.queryByRole('table')).toBeNull();

    const sessionsKpi = screen.getByRole('group', { name: 'Sesiones' });
    expect(within(sessionsKpi).getByText('2')).toBeInTheDocument();

    const bookingsKpi = screen.getByRole('group', { name: 'Inscriptos' });
    expect(within(bookingsKpi).getByText('5')).toBeInTheDocument();

    const freeKpi = screen.getByRole('group', { name: 'Cupos libres' });
    expect(within(freeKpi).getByText('19')).toBeInTheDocument();

    expect(screen.getByText('3/12')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Ver inscriptos/ })).toHaveLength(2);
  });

  it('switches between the week and a single day', async () => {
    const { fetchMock } = stubConsoles();
    const user = userEvent.setup();
    renderCoach();

    await screen.findByText('Pilates', {}, WAIT);

    await user.click(screen.getByRole('button', { name: 'Día' }));

    await waitFor(() => {
      const dayCall = fetchMock.mock.calls.find(([input]) => {
        const url = new URL(String(input), 'http://localhost');
        return (
          url.pathname.endsWith('/sessions') &&
          url.searchParams.get('from') !== null &&
          url.searchParams.get('from') === url.searchParams.get('to')
        );
      });
      expect(dayCall).toBeDefined();
    });
    expect(screen.getByRole('button', { name: 'Día' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('opens the roster in a bottom sheet on a phone', async () => {
    stubConsoles();
    const user = userEvent.setup();
    renderCoach();

    await user.click(
      await screen.findByRole('button', { name: /Ver inscriptos \(1\) de Pilates/ }, WAIT),
    );

    const dialog = await screen.findByRole('dialog', { name: /Inscriptos — Pilates/ }, WAIT);
    const roster = within(dialog);
    expect(await roster.findByText('Ada Lovelace', {}, WAIT)).toBeInTheDocument();
    expect(roster.getByText('ada@example.com')).toBeInTheDocument();
    expect(roster.getByText('1 reservado')).toBeInTheDocument();
    expect(roster.getByText('Grace Hopper')).toBeInTheDocument();
    expect(roster.getByText('#1')).toBeInTheDocument();

    await user.click(roster.getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('flags a member with a medical record in the roster without exposing details', async () => {
    stubConsoles({ roster: [makeBooking({ medicalAlert: true })] });
    const user = userEvent.setup();
    renderCoach();

    await user.click(
      await screen.findByRole('button', { name: /Ver inscriptos \(1\) de Pilates/ }, WAIT),
    );

    const roster = await screen.findByRole('region', { name: 'Inscriptos de la sesión' }, WAIT);
    expect(await within(roster).findByText('Ficha médica', {}, WAIT)).toBeInTheDocument();
    // The coach sees the flag, never the conditions or allergies behind it.
    expect(within(roster).queryByText(/Asma|Penicillin/)).toBeNull();
  });

  it('opens the next class in a sticky roster panel on a desktop viewport', async () => {
    stubDesktopViewport();
    stubConsoles({
      sessions: [
        upcomingSession({ id: 'session-1', activityId: 'activity-1' }),
        upcomingSession({
          id: 'session-2',
          activityId: 'activity-2',
          startAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
          endAt: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
        }),
      ],
      activities: [
        makeActivity({ id: 'activity-1', name: 'Pilates' }),
        makeActivity({ id: 'activity-2', name: 'CrossFit' }),
      ],
    });
    const user = userEvent.setup();
    renderCoach();

    const panel = await screen.findByRole('region', { name: 'Sesión seleccionada' }, WAIT);
    expect(within(panel).getByText('Pilates')).toBeInTheDocument();
    const roster = await screen.findByRole('region', { name: 'Inscriptos de la sesión' }, WAIT);
    expect(within(roster).getByText('Ada Lovelace')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.click(screen.getByRole('article', { name: /CrossFit/ }));

    expect(await within(panel).findByText('CrossFit', {}, WAIT)).toBeInTheDocument();
    expect(within(panel).queryByText('Pilates')).toBeNull();
  });

  it('checks a member in optimistically and confirms the change', async () => {
    const { fetchMock } = stubConsoles();
    const user = userEvent.setup();
    renderCoach();

    await user.click(
      await screen.findByRole('button', { name: /Ver inscriptos \(1\) de Pilates/ }, WAIT),
    );
    const roster = await screen.findByRole('region', { name: 'Inscriptos de la sesión' }, WAIT);
    expect(within(roster).getByRole('button', { name: 'Presente' })).toBeEnabled();
    expect(within(roster).getByRole('button', { name: 'Ausente' })).toBeEnabled();
    await user.click(within(roster).getByRole('button', { name: 'Presente' }));

    expect(await screen.findByText('Ingreso registrado.', {}, WAIT)).toBeInTheDocument();
    expect(await within(roster).findByText('Asistió', {}, WAIT)).toBeInTheDocument();

    const attendanceCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(String(attendanceCall?.[0])).toContain(
      '/sessions/session-1/bookings/booking-1/attendance',
    );
    expect(JSON.parse(String(attendanceCall?.[1]?.body))).toEqual({ status: 'attended' });
  });

  it('disables Presente before the class starts and explains the window', async () => {
    const start = Date.now() + 30 * 60 * 1000;
    stubConsoles({
      sessions: [
        makeSession({
          startAt: new Date(start).toISOString(),
          endAt: new Date(start + 60 * 60 * 1000).toISOString(),
        }),
      ],
    });
    const user = userEvent.setup();
    renderCoach();

    await user.click(
      await screen.findByRole('button', { name: /Ver inscriptos \(1\) de Pilates/ }, WAIT),
    );
    const roster = await screen.findByRole('region', { name: 'Inscriptos de la sesión' }, WAIT);

    expect(
      await within(roster).findByText('El check-in abre al iniciar la clase.', {}, WAIT),
    ).toBeInTheDocument();
    expect(within(roster).getByRole('button', { name: 'Presente' })).toBeDisabled();
    expect(within(roster).getByRole('button', { name: 'Ausente' })).toBeDisabled();
  });

  it('disables Presente after the grace window closes', async () => {
    const start = Date.now() - 3 * 60 * 60 * 1000;
    stubConsoles({
      sessions: [
        makeSession({
          startAt: new Date(start).toISOString(),
          endAt: new Date(start + 60 * 60 * 1000).toISOString(),
        }),
      ],
    });
    const user = userEvent.setup();
    renderCoach();

    await user.click(
      await screen.findByRole('button', { name: /Ver inscriptos \(1\) de Pilates/ }, WAIT),
    );
    const roster = await screen.findByRole('region', { name: 'Inscriptos de la sesión' }, WAIT);

    expect(await within(roster).findByText('El check-in ya cerró.', {}, WAIT)).toBeInTheDocument();
    expect(within(roster).getByRole('button', { name: 'Presente' })).toBeDisabled();
    expect(within(roster).getByRole('button', { name: 'Ausente' })).toBeDisabled();
  });

  it('marks a member as no-show and confirms the change', async () => {
    const { fetchMock } = stubConsoles();
    const user = userEvent.setup();
    renderCoach();

    await user.click(
      await screen.findByRole('button', { name: /Ver inscriptos \(1\) de Pilates/ }, WAIT),
    );
    const roster = await screen.findByRole('region', { name: 'Inscriptos de la sesión' }, WAIT);
    await user.click(within(roster).getByRole('button', { name: 'Ausente' }));

    expect(await screen.findByText('Socio marcado como ausente.', {}, WAIT)).toBeInTheDocument();
    expect(await within(roster).findByText('No asistió', {}, WAIT)).toBeInTheDocument();

    const attendanceCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(JSON.parse(String(attendanceCall?.[1]?.body))).toEqual({ status: 'no_show' });
  });

  it('removes a member after confirming the exact credit refund', async () => {
    const { fetchMock, state } = stubConsoles();
    const user = userEvent.setup();
    renderCoach();

    await user.click(
      await screen.findByRole('button', { name: /Ver inscriptos \(1\) de Pilates/ }, WAIT),
    );
    const roster = await screen.findByRole('region', { name: 'Inscriptos de la sesión' }, WAIT);
    await user.click(within(roster).getByRole('button', { name: 'Quitar de la clase' }));

    const dialog = await screen.findByRole('dialog', { name: 'Quitar de la clase' }, WAIT);
    expect(within(dialog).getByText(/Se le devolverá 1 crédito de su pase/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Quitar' }));

    expect(await screen.findByText('Socio quitado de la clase.', {}, WAIT)).toBeInTheDocument();
    const deleteCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'DELETE');
    expect(String(deleteCall?.[0])).toContain('/sessions/session-1/bookings/booking-1');
    expect(state.roster).toHaveLength(0);
    await waitFor(() => {
      expect(within(roster).queryByText('Ada Lovelace')).toBeNull();
    });
  });

  it('surfaces the window rejection and keeps the booking unchanged', async () => {
    stubConsoles({ attendanceFails: true });
    const user = userEvent.setup();
    renderCoach();

    await user.click(
      await screen.findByRole('button', { name: /Ver inscriptos \(1\) de Pilates/ }, WAIT),
    );
    const roster = await screen.findByRole('region', { name: 'Inscriptos de la sesión' }, WAIT);
    await user.click(within(roster).getByRole('button', { name: 'Presente' }));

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
