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
import type { UserSummary } from '../src/features/users/types';
import type { WaitlistEntry } from '../src/features/waitlist/types';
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

const COACH: UserSummary = {
  id: 'coach-1',
  name: 'Coach Ana',
  email: 'ana@example.com',
  roles: ['coach'],
  status: 'active',
};

const USERS: readonly UserSummary[] = [
  COACH,
  {
    id: 'member-1',
    name: 'Ada Lovelace',
    email: 'ada@example.com',
    roles: ['member'],
    status: 'active',
  },
  {
    id: 'member-2',
    name: 'Nina Inactive',
    email: 'nina@example.com',
    roles: ['member'],
    status: 'disabled',
  },
];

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
    startAt: '2026-10-21T09:00:00.000Z',
    endAt: '2026-10-21T10:00:00.000Z',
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
    userId: 'member-3',
    status: 'waiting',
    joinedAt: '2026-10-20T11:00:00.000Z',
    position: 1,
    member: { id: 'member-3', name: 'Grace Hopper', email: 'grace@example.com' },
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

interface StubDeskOptions {
  readonly lookupFails?: boolean;
  readonly sessions?: readonly Session[];
}

function stubDesk({
  lookupFails = false,
  sessions = [
    makeSession(),
    makeSession({
      id: 'session-2',
      activityId: 'activity-2',
      startAt: '2026-10-21T18:00:00.000Z',
      endAt: '2026-10-21T19:00:00.000Z',
      status: 'cancelled',
      cancelledAt: '2026-10-20T00:00:00.000Z',
    }),
  ],
}: StubDeskOptions = {}) {
  const state = { roster: [makeBooking()] };

  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname;
    const method = (init?.method ?? 'GET').toUpperCase();

    if (path.endsWith('/attendance') && method === 'PATCH') {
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
      return Promise.resolve(json({ waitlist: [makeWaitlistEntry()] }));
    }

    if (path.includes('/activities')) {
      return Promise.resolve(
        json({
          activities: [
            makeActivity(),
            makeActivity({ id: 'activity-2', name: 'Yoga Flow', category: 'other' }),
          ],
        }),
      );
    }

    if (path.includes('/users')) {
      const roles = url.searchParams.get('roles');
      const search = url.searchParams.get('search')?.toLowerCase();

      if (lookupFails && search) {
        return Promise.resolve(
          json({ error: { code: 'INTERNAL', message: 'Lookup unavailable' } }, 500),
        );
      }

      const allowedRoles = roles?.split(',');
      const byRole = allowedRoles
        ? USERS.filter((user) => user.roles.some((role) => allowedRoles.includes(role)))
        : USERS;
      const matches = search
        ? byRole.filter(
            (user) =>
              user.name.toLowerCase().includes(search) || user.email.toLowerCase().includes(search),
          )
        : byRole;
      return Promise.resolve(json({ users: matches }));
    }

    if (path.includes('/sessions') && method === 'GET') {
      return Promise.resolve(json({ sessions }));
    }

    return Promise.resolve(json({}));
  });

  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, state };
}

function renderDesk() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: 0 } },
  });
  const router = createMemoryRouter(routes, { initialEntries: ['/staff/desk'] });

  return render(
    <ThemeProvider theme={theme} defaultMode="dark">
      <QueryClientProvider client={queryClient}>
        <AuthProvider initialUser={reception}>
          <RouterProvider router={router} />
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

function sessionCards(): HTMLElement[] {
  return within(screen.getByRole('list', { name: 'Sesiones de hoy' })).getAllByRole('listitem');
}

function sessionRail(): HTMLElement[] {
  return screen.getAllByRole('button', { name: /Ver lista/ });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('reception console', () => {
  it("lists today's sessions in start-time order and marks cancelled ones", async () => {
    stubDesk();
    renderDesk();

    expect(await screen.findByText('Pilates', {}, WAIT)).toBeInTheDocument();

    const cards = sessionCards();
    const first = cards[0];
    const second = cards[1];
    if (!first || !second) throw new Error('Session rail is incomplete');

    expect(first).toHaveTextContent('Pilates');
    expect(second).toHaveTextContent('Yoga Flow');
    expect(within(second).getByText('Cancelada')).toBeInTheDocument();
    expect(first).toHaveTextContent('Coach Ana');
    expect(sessionRail()).toHaveLength(2);
  });

  it('summarizes the day with metrics that ignore cancelled sessions', async () => {
    stubDesk();
    renderDesk();

    const classes = await screen.findByRole('group', { name: 'Sesiones hoy' }, WAIT);
    const reservations = screen.getByRole('group', { name: 'Reservas hoy' });
    const spots = screen.getByRole('group', { name: 'Cupos libres' });

    expect(within(classes).getByText('1')).toBeInTheDocument();
    expect(within(reservations).getByText('1')).toBeInTheDocument();
    expect(within(spots).getByText('11')).toBeInTheDocument();
  });

  it('reveals the selected roster inline without hiding the rail', async () => {
    stubDesk();
    const user = userEvent.setup();
    renderDesk();

    await screen.findByText('Pilates', {}, WAIT);
    const [first] = sessionCards();
    if (!first) throw new Error('Session rail is empty');
    await user.click(within(first).getByRole('button', { name: /Ver lista/ }));

    const roster = await screen.findByRole('region', { name: 'Inscriptos de la sesión' }, WAIT);
    expect(within(roster).getByText('Ada Lovelace')).toBeInTheDocument();
    expect(within(roster).getByText('ada@example.com')).toBeInTheDocument();
    expect(within(roster).getByRole('button', { name: 'Presente' })).toBeInTheDocument();
    expect(
      within(roster).getByText('Quedan 11 cupos libres para esta sesión.'),
    ).toBeInTheDocument();

    const waitlist = screen.getByRole('region', { name: 'Lista de espera de la sesión' });
    expect(within(waitlist).getByText('Grace Hopper')).toBeInTheDocument();
    expect(within(waitlist).getByText('#1')).toBeInTheDocument();
    expect(within(waitlist).getByText('En espera')).toBeInTheDocument();

    expect(sessionRail()).toHaveLength(2);
  });

  it('shows an explicit empty state when there are no sessions today', async () => {
    stubDesk({ sessions: [] });
    renderDesk();

    expect(
      await screen.findByText('No hay sesiones programadas para hoy.', {}, WAIT),
    ).toBeInTheDocument();
    const classes = screen.getByRole('group', { name: 'Sesiones hoy' });
    expect(within(classes).getByText('0')).toBeInTheDocument();
  });

  it('labels every session with its desk state', async () => {
    const now = Date.now();
    const iso = (offsetMinutes: number) => new Date(now + offsetMinutes * 60_000).toISOString();

    stubDesk({
      sessions: [
        makeSession({ id: 'finished', startAt: iso(-180), endAt: iso(-120) }),
        makeSession({
          id: 'live',
          activityId: 'activity-2',
          startAt: iso(-30),
          endAt: iso(30),
        }),
        makeSession({ id: 'next', startAt: iso(60), endAt: iso(120) }),
        makeSession({
          id: 'cancelled',
          activityId: 'activity-2',
          status: 'cancelled',
          cancelledAt: '2026-10-20T00:00:00.000Z',
          startAt: iso(180),
          endAt: iso(240),
        }),
      ],
    });
    renderDesk();

    expect(await screen.findByText('En curso', {}, WAIT)).toBeInTheDocument();

    const [finished, live, next, cancelled] = sessionCards();
    if (!finished || !live || !next || !cancelled) {
      throw new Error('Session rail is incomplete');
    }
    expect(within(finished).getByText('Finalizada')).toBeInTheDocument();
    expect(within(live).getByText('En curso')).toBeInTheDocument();
    expect(within(next).getByText('Próxima')).toBeInTheDocument();
    expect(within(cancelled).getByText('Cancelada')).toBeInTheDocument();
  });

  it('shows the live status strip and refetches the day on sync', async () => {
    const { fetchMock } = stubDesk();
    const user = userEvent.setup();
    renderDesk();

    expect(await screen.findByText('Sistema activo', {}, WAIT)).toBeInTheDocument();
    await screen.findByText('Pilates', {}, WAIT);

    const sessionCalls = () =>
      fetchMock.mock.calls.filter(([input]) => String(input).includes('/sessions?')).length;
    const before = sessionCalls();
    const sync = screen.getByRole('button', { name: 'Sincronizar' });
    await waitFor(() => expect(sync).toBeEnabled());

    await user.click(sync);
    await waitFor(() => expect(sessionCalls()).toBeGreaterThan(before));
  });

  it('looks up active members by name or email and hides inactive accounts', async () => {
    const { fetchMock } = stubDesk();
    const user = userEvent.setup();
    renderDesk();

    const field = await screen.findByLabelText('Buscar un socio', {}, WAIT);
    await user.type(field, 'example.com');

    expect(await screen.findByText('Ada Lovelace', {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText('ada@example.com')).toBeInTheDocument();
    expect(screen.getByText('Socio')).toBeInTheDocument();
    expect(screen.getByText('Activo')).toBeInTheDocument();
    expect(screen.queryByText('Nina Inactive')).toBeNull();

    const lookupCall = fetchMock.mock.calls.find(([input]) =>
      String(input).includes('search=example.com'),
    );
    expect(lookupCall).toBeTruthy();
  });

  it('shows an empty state when no member matches the search', async () => {
    stubDesk();
    const user = userEvent.setup();
    renderDesk();

    await screen.findByText('Pilates', {}, WAIT);
    await user.type(screen.getByLabelText('Buscar un socio'), 'zzz');

    expect(
      await screen.findByText('Ningún socio coincide con la búsqueda.', {}, WAIT),
    ).toBeInTheDocument();
  });

  it('shows a retryable error when the member lookup fails', async () => {
    const { fetchMock } = stubDesk({ lookupFails: true });
    const user = userEvent.setup();
    renderDesk();

    await screen.findByText('Pilates', {}, WAIT);
    await user.type(screen.getByLabelText('Buscar un socio'), 'ada');

    expect(
      await screen.findByText('No se pudieron cargar los datos', {}, WAIT),
    ).toBeInTheDocument();

    const searchCalls = () =>
      fetchMock.mock.calls.filter(([input]) => String(input).includes('search=ada')).length;
    const before = searchCalls();

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    await waitFor(() => expect(searchCalls()).toBeGreaterThan(before));
  });

  it('marks a member as no-show at the desk', async () => {
    const { fetchMock } = stubDesk();
    const user = userEvent.setup();
    renderDesk();

    await screen.findByText('Pilates', {}, WAIT);
    const [first] = sessionRail();
    if (!first) throw new Error('Session rail is empty');
    await user.click(first);

    const roster = await screen.findByRole('region', { name: 'Inscriptos de la sesión' }, WAIT);
    await user.click(within(roster).getByRole('button', { name: 'Ausente' }));

    expect(await screen.findByText('Socio marcado como ausente.', {}, WAIT)).toBeInTheDocument();
    expect(await within(roster).findByText('No asistió', {}, WAIT)).toBeInTheDocument();
    expect(within(roster).queryByRole('button', { name: 'Presente' })).toBeNull();

    const attendanceCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(JSON.parse(String(attendanceCall?.[1]?.body))).toEqual({ status: 'no_show' });
  });

  it('checks a member in at the desk and confirms the change', async () => {
    const { fetchMock } = stubDesk();
    const user = userEvent.setup();
    renderDesk();

    await screen.findByText('Pilates', {}, WAIT);
    const [first] = sessionRail();
    if (!first) throw new Error('Session rail is empty');
    await user.click(first);

    const roster = await screen.findByRole('region', { name: 'Inscriptos de la sesión' }, WAIT);
    await user.click(within(roster).getByRole('button', { name: 'Presente' }));

    expect(await screen.findByText('Ingreso registrado.', {}, WAIT)).toBeInTheDocument();
    expect(await within(roster).findByText('Asistió', {}, WAIT)).toBeInTheDocument();
    expect(within(roster).queryByRole('button', { name: 'Presente' })).toBeNull();

    const attendanceCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(JSON.parse(String(attendanceCall?.[1]?.body))).toEqual({ status: 'attended' });
  });

  it('renders a forbidden state instead of desk data on a 403', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(json({ error: { code: 'FORBIDDEN', message: 'Missing role' } }, 403)),
    );
    renderDesk();

    expect(await screen.findByText('Acceso denegado', {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByLabelText('Buscar un socio')).toBeNull();
  });
});
