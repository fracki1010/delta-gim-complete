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
import { addDaysToKey, formatDayChip, startOfWeek } from '../src/features/booking/lib/dates';
import type { Session, SessionRule } from '../src/features/sessions/types';
import type { UserSummary } from '../src/features/users/types';
import { EMPTY_PROFILE } from './utils/userProfile';
import { formatDayLabel, formatDayShort } from '../src/features/staff/lib/agenda';
import { theme } from '../src/theme/theme';

const WAIT = { timeout: 5_000 } as const;
const WEEK_START = startOfWeek();
const MONDAY_LABEL = `Sesiones del ${formatDayLabel(WEEK_START)}`;

const admin: AuthUser = {
  id: 'user-admin',
  email: 'admin@example.com',
  displayName: 'Admin',
  avatarUrl: null,
  roles: ['admin'],
  tenantId: 'tenant-1',
  status: 'active',
};

const coachUser: AuthUser = {
  id: 'coach-1',
  email: 'ana@example.com',
  displayName: 'Coach Ana',
  avatarUrl: null,
  roles: ['coach'],
  tenantId: 'tenant-1',
  status: 'active',
};

const COACH: UserSummary = {
  ...EMPTY_PROFILE,
  id: 'coach-1',
  name: 'Coach Ana',
  email: 'ana@example.com',
  roles: ['coach'],
  status: 'active',
};

const MEMBER: UserSummary = {
  ...EMPTY_PROFILE,
  id: 'member-9',
  name: 'Grace Hopper',
  email: 'grace@example.com',
  roles: ['member'],
  status: 'active',
};

const ACTIVITY: Activity = {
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
};

const CROSS_ACTIVITY: Activity = {
  ...ACTIVITY,
  id: 'activity-cross',
  name: 'Cross Training',
  category: 'cross',
  color: '#4ade80',
};

const YOGA_ACTIVITY: Activity = {
  ...ACTIVITY,
  id: 'activity-yoga',
  name: 'Yoga',
  category: 'flexibility',
  durationMinutes: 60,
  defaultCapacity: 20,
};

/** Same display name as the inactive duplicate, but a different capacity. */
const FUNCIONAL_ACTIVE: Activity = {
  ...ACTIVITY,
  id: 'activity-funcional-active',
  name: 'Funcional',
  category: 'functional',
  durationMinutes: 60,
  defaultCapacity: 4,
};

const FUNCIONAL_INACTIVE: Activity = {
  ...FUNCIONAL_ACTIVE,
  id: 'activity-funcional-inactive',
  defaultCapacity: 6,
  isActive: false,
};

function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    id: 'session-1',
    tenantId: 'tenant-1',
    activityId: 'activity-1',
    coachId: 'coach-1',
    coach: { id: 'coach-1', name: COACH.name, avatarUrl: null },
    startAt: `${WEEK_START}T09:00:00.000Z`,
    endAt: `${WEEK_START}T09:45:00.000Z`,
    timezone: 'UTC',
    capacity: 12,
    bookedCount: 4,
    availableSpots: 8,
    waitingCount: 0,
    status: 'scheduled',
    source: 'manual',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeRule(overrides: Partial<SessionRule> = {}): SessionRule {
  return {
    id: 'rule-1',
    activityId: 'activity-1',
    coachId: 'coach-1',
    weekdays: [1, 3, 5],
    startTime: '09:00',
    durationMinutes: 45,
    capacity: 12,
    timezone: 'UTC',
    startsOn: WEEK_START,
    endsOn: null,
    isActive: true,
    ...overrides,
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** Stateful stub for the schedule, recurrence and catalog endpoints. */
function stubSchedule(
  options: {
    readonly activities?: Activity[];
    readonly sessions?: Session[];
    readonly rules?: SessionRule[];
  } = {},
) {
  const activities = options.activities ?? [ACTIVITY];
  const sessions: Session[] = options.sessions ?? [
    makeSession(),
    makeSession({
      id: 'session-2',
      startAt: `${WEEK_START}T18:00:00.000Z`,
      endAt: `${WEEK_START}T18:45:00.000Z`,
      status: 'cancelled',
      cancelledAt: '2026-01-02T00:00:00.000Z',
    }),
  ];
  const rules: SessionRule[] = [...(options.rules ?? [])];
  let generated = false;

  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname;
    const method = (init?.method ?? 'GET').toUpperCase();

    if (path.endsWith('/sessions/rules') && method === 'GET') {
      return Promise.resolve(json({ rules }));
    }

    if (path.includes('/sessions/rules/') && method === 'DELETE') {
      const id = path.split('/').at(-1);
      const index = rules.findIndex((rule) => rule.id === id);
      if (index >= 0) rules.splice(index, 1);
      return Promise.resolve(new Response(null, { status: 204 }));
    }

    if (path.includes('/sessions/rules/') && path.endsWith('/delete') && method === 'POST') {
      const id = path.split('/').at(-2);
      const index = rules.findIndex((rule) => rule.id === id);
      if (index >= 0) rules.splice(index, 1);
      return Promise.resolve(json({ deleted: 0 }));
    }

    if (path.endsWith('/sessions/generate') && method === 'POST') {
      const body = JSON.parse(String(init?.body)) as { weekdays: number[] };
      const result = generated
        ? { created: 0, skipped: 6, sessions: [] }
        : { created: 6, skipped: 0, sessions: [] };
      generated = true;
      return Promise.resolve(json({ ...result, weekdays: body.weekdays }));
    }

    if (path.endsWith('/sessions/suspend') && method === 'POST') {
      const body = JSON.parse(String(init?.body)) as {
        activityId?: string;
        from: string;
        to: string;
      };
      const affected = sessions.filter(
        (session) =>
          session.status === 'scheduled' &&
          (!body.activityId || session.activityId === body.activityId) &&
          session.startAt.slice(0, 10) >= body.from &&
          session.startAt.slice(0, 10) <= body.to,
      );
      for (const session of affected) {
        const index = sessions.findIndex((candidate) => candidate.id === session.id);
        if (index >= 0) sessions[index] = { ...session, status: 'cancelled' };
      }
      return Promise.resolve(
        json({ suspended: affected.length, sessionIds: affected.map((session) => session.id) }),
      );
    }

    if (path.endsWith('/sessions') && method === 'POST') {
      const body = JSON.parse(String(init?.body)) as Partial<Session>;
      const created = makeSession({
        id: 'session-new',
        activityId: body.activityId ?? 'activity-1',
        capacity: body.capacity ?? 12,
        bookedCount: 0,
        availableSpots: body.capacity ?? 12,
        startAt: body.startAt ?? `${WEEK_START}T09:00:00.000Z`,
      });
      sessions.push(created);
      return Promise.resolve(json({ session: created }, 201));
    }

    if (path.includes('/sessions/') && method === 'PATCH') {
      const id = path.split('/').at(-1);
      const index = sessions.findIndex((session) => session.id === id);
      const current = sessions.at(index);
      const body = JSON.parse(String(init?.body)) as { capacity?: number };
      if (!current) return Promise.resolve(json({}, 404));
      if (body.capacity !== undefined && body.capacity < current.bookedCount) {
        return Promise.resolve(
          json(
            {
              error: {
                code: 'CAPACITY_BELOW_BOOKED',
                message: 'Capacity cannot be lower than the booked count',
              },
            },
            409,
          ),
        );
      }
      const updated: Session = { ...current, ...body, id: current.id };
      sessions[index] = updated;
      return Promise.resolve(json({ session: updated }));
    }

    if (path.includes('/sessions/') && method === 'DELETE') {
      const id = path.split('/').at(-1);
      const index = sessions.findIndex((session) => session.id === id);
      const current = sessions.at(index);
      if (current) sessions[index] = { ...current, status: 'cancelled' };
      return Promise.resolve(new Response(null, { status: 204 }));
    }

    if (path.endsWith('/sessions') && method === 'GET') {
      const includeCancelled = url.searchParams.get('includeCancelled') === 'true';
      const visible = includeCancelled
        ? sessions
        : sessions.filter((session) => session.status === 'scheduled');
      return Promise.resolve(
        json({ sessions: [...visible].sort((a, b) => a.startAt.localeCompare(b.startAt)) }),
      );
    }

    if (path.includes('/activities')) {
      return Promise.resolve(json({ activities }));
    }

    if (path.endsWith('/bookings/on-behalf') && method === 'POST') {
      const body = JSON.parse(String(init?.body)) as { userId: string };
      return Promise.resolve(
        json(
          {
            booking: {
              id: `booking-${body.userId}`,
              tenantId: 'tenant-1',
              sessionId: 'session-1',
              userId: body.userId,
              status: 'booked',
              bookedAt: new Date().toISOString(),
              member: { id: body.userId, name: MEMBER.name, email: MEMBER.email },
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          },
          201,
        ),
      );
    }

    if (path.includes('/users')) {
      const search = url.searchParams.get('search')?.toLowerCase() ?? '';
      const directory = [COACH, MEMBER];
      const matches = search
        ? directory.filter(
            (user) =>
              user.name.toLowerCase().includes(search) || user.email.toLowerCase().includes(search),
          )
        : directory;
      return Promise.resolve(json({ users: matches }));
    }

    return Promise.resolve(json({}));
  });

  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, sessions, rules };
}

function renderSchedule(user: AuthUser = admin, path = '/staff/schedule') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: 0 } },
  });
  const router = createMemoryRouter(routes, { initialEntries: [path] });

  return render(
    <ThemeProvider theme={theme} defaultMode="dark">
      <QueryClientProvider client={queryClient}>
        <AuthProvider initialUser={user}>
          <RouterProvider router={router} />
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

/** The Monday section of the visible week, addressed by its accessible name. */
function findMonday(): Promise<HTMLElement> {
  return screen.findByRole('region', { name: MONDAY_LABEL }, WAIT);
}

function sessionCard(container: HTMLElement, id: string): HTMLElement {
  return within(container).getByTestId(`session-card-${id}`);
}

async function chooseActivity(name = 'Pilates') {
  const trigger = screen.getByRole('combobox', { name: 'Actividad' });
  await userEvent.setup().click(trigger);
  await userEvent.setup().click(await screen.findByRole('option', { name }, WAIT));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('admin weekly schedule', () => {
  it('groups the week by day and hides cancelled sessions by default', async () => {
    stubSchedule();
    const user = userEvent.setup();
    renderSchedule();

    const monday = await findMonday();
    expect(within(monday).getByText('Pilates')).toBeInTheDocument();
    expect(within(monday).getAllByTestId(/^session-card-/)).toHaveLength(1);

    // Empty days keep the week structure and say so instead of disappearing.
    expect(screen.getAllByText('Sin sesiones').length).toBe(6);

    await user.click(screen.getByRole('switch', { name: 'Ver canceladas' }));

    expect(await screen.findByText('Cancelada', {}, WAIT)).toBeInTheDocument();
    const cards = within(await findMonday()).getAllByTestId(/^session-card-/);
    expect(cards).toHaveLength(2);
    expect(cards[0]).toHaveAttribute('data-testid', 'session-card-session-1');
    expect(cards[1]).toHaveAttribute('data-testid', 'session-card-session-2');
  });

  it('summarizes the scheduled week with session, capacity and occupancy KPIs', async () => {
    stubSchedule();
    renderSchedule();

    await findMonday();
    const sessionsKpi = await screen.findByRole('group', { name: 'Sesiones' }, WAIT);
    expect(within(sessionsKpi).getByText('1')).toBeInTheDocument();

    const capacityKpi = screen.getByRole('group', { name: 'Cupos totales' });
    expect(within(capacityKpi).getByText('12')).toBeInTheDocument();

    const occupancyKpi = screen.getByRole('group', { name: 'Ocupación' });
    expect(within(occupancyKpi).getByText('33%')).toBeInTheDocument();
    expect(within(occupancyKpi).getByText('4 de 12 reservados')).toBeInTheDocument();
  });

  it('narrows the agenda to a day pill and restores the whole week', async () => {
    stubSchedule();
    const user = userEvent.setup();
    renderSchedule();

    await findMonday();
    const { weekday, day } = formatDayChip(WEEK_START);
    const dayLabel = `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${day}`;
    await user.click(screen.getByRole('button', { name: dayLabel }));

    expect(screen.getAllByRole('region', { name: /^Sesiones del/ })).toHaveLength(1);
    expect(screen.getByRole('region', { name: MONDAY_LABEL })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Semana' }));
    expect(screen.getAllByRole('region', { name: /^Sesiones del/ })).toHaveLength(7);
  });

  it('shows the week total and per-day counts on the day pills', async () => {
    stubSchedule();
    const user = userEvent.setup();
    renderSchedule();

    await findMonday();
    const rail = screen.getByRole('group', { name: 'Día de la semana' });
    const weekPill = within(rail).getByRole('button', { name: 'Semana' });
    expect(weekPill).toHaveAttribute('aria-pressed', 'true');
    expect(within(weekPill).getByText('1')).toBeInTheDocument();

    const { weekday, day } = formatDayChip(WEEK_START);
    const dayLabel = `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${day}`;
    const mondayPill = within(rail).getByRole('button', { name: dayLabel });
    expect(mondayPill).toHaveAttribute('aria-pressed', 'false');
    expect(within(mondayPill).getByTestId(`day-count-${WEEK_START}`)).toHaveTextContent('1');

    await user.click(mondayPill);
    expect(mondayPill).toHaveAttribute('aria-pressed', 'true');
    expect(weekPill).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows per-category counts and toggles the activity chip selection', async () => {
    const crossSession = makeSession({
      id: 'session-cross',
      activityId: CROSS_ACTIVITY.id,
      startAt: `${WEEK_START}T10:00:00.000Z`,
      endAt: `${WEEK_START}T10:45:00.000Z`,
    });
    stubSchedule({
      activities: [ACTIVITY, CROSS_ACTIVITY],
      sessions: [makeSession(), crossSession],
    });
    const user = userEvent.setup();
    renderSchedule();

    await findMonday();
    const rail = screen.getByRole('group', { name: 'Filtrar por actividad' });
    const allChip = within(rail).getByRole('button', { name: 'Todas' });
    const crossChip = within(rail).getByRole('button', { name: 'Cross' });
    const cycleChip = within(rail).getByRole('button', { name: 'Cycle' });

    expect(allChip).toHaveAttribute('aria-pressed', 'true');
    expect(within(allChip).getByTestId('activity-count-all')).toHaveTextContent('2');
    expect(within(crossChip).getByTestId('activity-count-cross')).toHaveTextContent('1');
    expect(within(cycleChip).getByTestId('activity-count-cycle')).toHaveTextContent('0');

    await user.click(crossChip);
    expect(crossChip).toHaveAttribute('aria-pressed', 'true');
    expect(allChip).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByText('Pilates')).toBeNull();
    expect(within(await findMonday()).getByText('Cross Training')).toBeInTheDocument();
  });

  it('filters sessions by activity category and shows an empty filter state', async () => {
    const crossSession = makeSession({
      id: 'session-cross',
      activityId: CROSS_ACTIVITY.id,
      startAt: `${WEEK_START}T10:00:00.000Z`,
      endAt: `${WEEK_START}T10:45:00.000Z`,
    });
    stubSchedule({
      activities: [ACTIVITY, CROSS_ACTIVITY],
      sessions: [makeSession(), crossSession],
    });
    const user = userEvent.setup();
    renderSchedule();

    const monday = await findMonday();
    expect(within(monday).getByText('Pilates')).toBeInTheDocument();
    expect(within(monday).getByText('Cross Training')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cross' }));
    expect(within(await findMonday()).getByText('Cross Training')).toBeInTheDocument();
    expect(screen.queryByText('Pilates')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Cycle' }));
    expect(await screen.findByText('No hay sesiones para este filtro.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Otras' }));
    expect(within(await findMonday()).getByText('Pilates')).toBeInTheDocument();
    expect(screen.queryByText('Cross Training')).toBeNull();
  });

  it('opens the shared roster dialog from a session card', async () => {
    const { fetchMock } = stubSchedule();
    const user = userEvent.setup();
    renderSchedule();

    const card = sessionCard(await findMonday(), 'session-1');
    await user.click(within(card).getByRole('button', { name: /^Ver inscriptos \(4\)/ }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Asistentes')).toBeInTheDocument();
    expect(within(dialog).getByText('Lista de espera')).toBeInTheDocument();

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(([input]) =>
          String(input).includes('/sessions/session-1/bookings'),
        ),
      ).toBe(true),
    );

    await user.click(within(dialog).getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('lets an admin add a member on their behalf from the roster', async () => {
    const { fetchMock } = stubSchedule();
    const user = userEvent.setup();
    renderSchedule(admin);

    const card = sessionCard(await findMonday(), 'session-1');
    await user.click(within(card).getByRole('button', { name: /^Ver inscriptos \(4\)/ }));

    const rosterDialog = await screen.findByRole('dialog', { name: /Inscriptos — Pilates/ });
    await user.click(within(rosterDialog).getByRole('button', { name: 'Anotar' }));

    const addDialog = await screen.findByRole('dialog', { name: 'Anotar socio en la sesión' });
    await user.type(within(addDialog).getByLabelText('Buscar socio'), 'grace');
    const option = await within(addDialog).findByRole('button', { name: /Grace Hopper/ }, WAIT);
    await user.click(option);
    await user.click(within(addDialog).getByRole('button', { name: 'Anotar en la sesión' }));

    expect(await screen.findByText('Socio anotado.', {}, WAIT)).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(
      ([input, init]) =>
        String(input).includes('/bookings/on-behalf') &&
        (init?.method ?? 'GET').toUpperCase() === 'POST',
    );
    expect(String(call?.[0])).toContain('/sessions/session-1/bookings/on-behalf');
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ userId: 'member-9' });
  });

  it('keeps the coach roster free of the add-member and suspend actions', async () => {
    stubSchedule();
    const user = userEvent.setup();
    renderSchedule(coachUser);

    const card = sessionCard(await findMonday(), 'session-1');
    await user.click(within(card).getByRole('button', { name: /^Ver inscriptos \(4\)/ }));

    const rosterDialog = await screen.findByRole('dialog', { name: /Inscriptos — Pilates/ });
    expect(within(rosterDialog).queryByRole('button', { name: 'Anotar' })).toBeNull();
    expect(within(rosterDialog).queryByRole('button', { name: 'Suspender clase' })).toBeNull();
  });

  it('closes a whole gym day from its header, cancelling every class of that day', async () => {
    const { fetchMock } = stubSchedule();
    const user = userEvent.setup();
    renderSchedule(admin);

    await findMonday();
    await user.click(screen.getAllByRole('button', { name: 'Cerrar día' })[0]!);

    const closeDialog = await screen.findByRole('dialog', { name: 'Cerrar día' });
    expect(within(closeDialog).getByLabelText('Actividad')).toHaveValue('Todas las actividades');
    expect(within(closeDialog).queryByLabelText('Aplica a')).toBeNull();
    expect(within(closeDialog).getByLabelText('Desde')).toHaveValue(WEEK_START);
    expect(within(closeDialog).getByLabelText('Hasta')).toHaveValue(WEEK_START);
    expect(await within(closeDialog).findByText(/Se suspenderá/, {}, WAIT)).toBeInTheDocument();

    await user.type(within(closeDialog).getByLabelText('Motivo (opcional)'), 'Navidad');
    await user.click(within(closeDialog).getByRole('button', { name: 'Suspender clases' }));

    expect(await screen.findByText(/suspendidas\./, {}, WAIT)).toBeInTheDocument();

    const suspendCall = fetchMock.mock.calls.find(
      ([input, init]) =>
        String(input).endsWith('/sessions/suspend') &&
        (init?.method ?? 'GET').toUpperCase() === 'POST',
    );
    expect(JSON.parse(String(suspendCall?.[1]?.body))).toEqual({
      from: WEEK_START,
      to: WEEK_START,
      reason: 'Navidad',
    });
  });

  it('suspends every class of an activity over the prefilled date range', async () => {
    const second = makeSession({
      id: 'session-3',
      startAt: `${WEEK_START}T11:00:00.000Z`,
      endAt: `${WEEK_START}T11:45:00.000Z`,
    });
    const { fetchMock } = stubSchedule({ sessions: [makeSession(), second] });
    const user = userEvent.setup();
    renderSchedule(admin);

    const card = sessionCard(await findMonday(), 'session-1');
    await user.click(within(card).getByRole('button', { name: /^Ver inscriptos \(4\)/ }));

    const rosterDialog = await screen.findByRole('dialog', { name: /Inscriptos — Pilates/ });
    await user.click(within(rosterDialog).getByRole('button', { name: 'Suspender clase' }));

    const suspendDialog = await screen.findByRole('dialog', { name: 'Suspender clase' });
    expect(within(suspendDialog).getByLabelText('Actividad')).toHaveValue('Pilates');
    expect(within(suspendDialog).getByLabelText('Desde')).toHaveValue(WEEK_START);
    expect(within(suspendDialog).getByLabelText('Hasta')).toHaveValue(WEEK_START);
    expect(
      await within(suspendDialog).findByText('Se suspenderán 2 clases', {}, WAIT),
    ).toBeInTheDocument();

    await user.type(within(suspendDialog).getByLabelText('Motivo (opcional)'), 'Feriado');
    await user.click(within(suspendDialog).getByRole('button', { name: 'Suspender clases' }));

    expect(await screen.findByText('2 clases suspendidas.', {}, WAIT)).toBeInTheDocument();

    const suspendCall = fetchMock.mock.calls.find(
      ([input, init]) =>
        String(input).endsWith('/sessions/suspend') &&
        (init?.method ?? 'GET').toUpperCase() === 'POST',
    );
    expect(JSON.parse(String(suspendCall?.[1]?.body))).toEqual({
      activityId: 'activity-1',
      from: WEEK_START,
      to: WEEK_START,
      reason: 'Feriado',
    });
  });

  it('fills the quick suspend presets and submits the whole week', async () => {
    const second = makeSession({
      id: 'session-3',
      startAt: `${WEEK_START}T11:00:00.000Z`,
      endAt: `${WEEK_START}T11:45:00.000Z`,
    });
    const { fetchMock } = stubSchedule({ sessions: [makeSession(), second] });
    const user = userEvent.setup();
    renderSchedule(admin);

    const card = sessionCard(await findMonday(), 'session-1');
    await user.click(within(card).getByRole('button', { name: /^Ver inscriptos \(4\)/ }));

    const rosterDialog = await screen.findByRole('dialog', { name: /Inscriptos — Pilates/ });
    await user.click(within(rosterDialog).getByRole('button', { name: 'Suspender clase' }));

    const suspendDialog = await screen.findByRole('dialog', { name: 'Suspender clase' });
    const from = within(suspendDialog).getByLabelText('Desde');
    const to = within(suspendDialog).getByLabelText('Hasta');

    await user.click(within(suspendDialog).getByRole('button', { name: 'Próxima semana' }));
    expect(from).toHaveValue(addDaysToKey(WEEK_START, 7));
    expect(to).toHaveValue(addDaysToKey(WEEK_START, 13));

    await user.click(within(suspendDialog).getByRole('button', { name: 'Solo este día' }));
    expect(from).toHaveValue(WEEK_START);
    expect(to).toHaveValue(WEEK_START);

    await user.click(within(suspendDialog).getByRole('button', { name: 'Esta semana' }));
    expect(from).toHaveValue(WEEK_START);
    expect(to).toHaveValue(addDaysToKey(WEEK_START, 6));
    expect(
      await within(suspendDialog).findByText('Se suspenderán 2 clases', {}, WAIT),
    ).toBeInTheDocument();

    await user.click(within(suspendDialog).getByRole('button', { name: 'Suspender clases' }));
    expect(await screen.findByText('2 clases suspendidas.', {}, WAIT)).toBeInTheDocument();

    const suspendCall = fetchMock.mock.calls.find(
      ([input, init]) =>
        String(input).endsWith('/sessions/suspend') &&
        (init?.method ?? 'GET').toUpperCase() === 'POST',
    );
    expect(JSON.parse(String(suspendCall?.[1]?.body))).toEqual({
      activityId: 'activity-1',
      from: WEEK_START,
      to: addDaysToKey(WEEK_START, 6),
    });
  });

  it('suspends every activity when the scope is "Todas las actividades"', async () => {
    const crossSession = makeSession({
      id: 'session-cross',
      activityId: CROSS_ACTIVITY.id,
      startAt: `${WEEK_START}T10:00:00.000Z`,
      endAt: `${WEEK_START}T10:45:00.000Z`,
    });
    const { fetchMock } = stubSchedule({
      activities: [ACTIVITY, CROSS_ACTIVITY],
      sessions: [makeSession(), crossSession],
    });
    const user = userEvent.setup();
    renderSchedule(admin);

    const card = sessionCard(await findMonday(), 'session-1');
    await user.click(within(card).getByRole('button', { name: /^Ver inscriptos \(4\)/ }));

    const rosterDialog = await screen.findByRole('dialog', { name: /Inscriptos — Pilates/ });
    await user.click(within(rosterDialog).getByRole('button', { name: 'Suspender clase' }));

    const suspendDialog = await screen.findByRole('dialog', { name: 'Suspender clase' });
    await user.click(within(suspendDialog).getByRole('button', { name: 'Todas las actividades' }));
    await user.click(within(suspendDialog).getByRole('button', { name: 'Esta semana' }));

    expect(
      await within(suspendDialog).findByText('Se suspenderán 2 clases', {}, WAIT),
    ).toBeInTheDocument();

    await user.click(within(suspendDialog).getByRole('button', { name: 'Suspender clases' }));
    expect(await screen.findByText('2 clases suspendidas.', {}, WAIT)).toBeInTheDocument();

    const suspendCall = fetchMock.mock.calls.find(
      ([input, init]) =>
        String(input).endsWith('/sessions/suspend') &&
        (init?.method ?? 'GET').toUpperCase() === 'POST',
    );
    const payload = JSON.parse(String(suspendCall?.[1]?.body)) as Record<string, unknown>;
    expect(payload).toEqual({ from: WEEK_START, to: addDaysToKey(WEEK_START, 6) });
    expect(payload).not.toHaveProperty('activityId');
  });

  it('deletes a recurrence after confirmation and calls the delete endpoint', async () => {
    const { fetchMock, rules } = stubSchedule({ rules: [makeRule()] });
    const user = userEvent.setup();
    renderSchedule(admin, '/staff/schedule/recurrences');

    const panel = await screen.findByLabelText('Recurrencias activas', {}, WAIT);
    await user.click(await within(panel).findByRole('button', { name: 'Eliminar' }, WAIT));

    const confirm = await screen.findByRole('dialog', { name: '¿Eliminar recurrencia?' });
    expect(confirm).toHaveTextContent('Se cancelarán las clases futuras');
    await user.click(within(confirm).getByRole('button', { name: 'Eliminar' }));

    expect(await screen.findByText('Recurrencia eliminada.', {}, WAIT)).toBeInTheDocument();
    expect(rules).toHaveLength(0);

    const deleteCall = fetchMock.mock.calls.find(
      ([input, init]) =>
        String(input).includes('/sessions/rules/rule-1/delete') &&
        (init?.method ?? 'GET').toUpperCase() === 'POST',
    );
    expect(deleteCall).toBeDefined();
  });

  it('opens the recurrence dialog from the bottom banner', async () => {
    stubSchedule();
    const user = userEvent.setup();
    renderSchedule();

    await findMonday();
    expect(screen.getByText('Plantilla recurrente')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Replicar horario' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Generar semana')).toBeInTheDocument();
  });

  it('creates a one-off session and refreshes the week', async () => {
    const { fetchMock } = stubSchedule();
    const user = userEvent.setup();
    renderSchedule();

    await findMonday();
    await user.click(screen.getByRole('button', { name: 'Nueva sesión' }));

    const dialog = await screen.findByRole('dialog');
    const activity = within(dialog).getByRole('combobox', { name: 'Actividad' });
    await user.click(activity);
    await user.click(await screen.findByRole('option', { name: 'Pilates' }, WAIT));

    // The selected activity pre-fills both inherited fields.
    const capacity = within(dialog).getByLabelText('Capacidad');
    const duration = within(dialog).getByLabelText('Duración (minutos)');
    expect(capacity).toHaveValue(12);
    expect(duration).toHaveValue(45);

    await user.clear(capacity);
    await user.type(capacity, '10');
    await user.click(within(dialog).getByRole('button', { name: 'Crear sesión' }));

    expect(await screen.findByText('Sesión creada.', {}, WAIT)).toBeInTheDocument();

    const postCall = fetchMock.mock.calls.find(
      ([input, init]) =>
        String(input).endsWith('/sessions') && (init?.method ?? 'GET').toUpperCase() === 'POST',
    );
    const payload = JSON.parse(String(postCall?.[1]?.body)) as Record<string, unknown>;
    expect(payload).toMatchObject({
      activityId: 'activity-1',
      capacity: 10,
      durationMinutes: 45,
    });
    expect(payload).not.toHaveProperty('location');
    expect(payload).not.toHaveProperty('zone');
  });

  it('offers only active activities in the one-off session dialog', async () => {
    stubSchedule({
      activities: [FUNCIONAL_ACTIVE, FUNCIONAL_INACTIVE],
      sessions: [makeSession({ id: 'session-funcional', activityId: FUNCIONAL_ACTIVE.id })],
    });
    const user = userEvent.setup();
    renderSchedule();

    await findMonday();
    await user.click(screen.getByRole('button', { name: 'Nueva sesión' }));

    const dialog = await screen.findByRole('dialog');
    const capacity = within(dialog).getByLabelText('Capacidad');
    // The default comes from the active template (capacity 4), never the
    // inactive duplicate (capacity 6).
    await waitFor(() => expect(capacity).toHaveValue(4));

    const activity = within(dialog).getByRole('combobox', { name: 'Actividad' });
    await user.click(activity);
    const options = await screen.findAllByRole('option', { name: 'Funcional' }, WAIT);
    expect(options).toHaveLength(1);

    await user.click(options[0]!);
    expect(capacity).toHaveValue(4);
    expect(within(dialog).getByLabelText('Duración (minutos)')).toHaveValue(60);
  });

  it('generates a recurrence with the active activity, never the inactive duplicate', async () => {
    const { fetchMock } = stubSchedule({
      activities: [FUNCIONAL_ACTIVE, FUNCIONAL_INACTIVE],
      sessions: [makeSession({ id: 'session-funcional', activityId: FUNCIONAL_ACTIVE.id })],
    });
    const user = userEvent.setup();
    renderSchedule();

    await findMonday();
    await user.click(screen.getByRole('button', { name: 'Generar semana' }));

    const dialog = await screen.findByRole('dialog');
    const capacity = within(dialog).getByLabelText('Capacidad');
    await waitFor(() => expect(capacity).toHaveValue(4));

    const activity = within(dialog).getByRole('combobox', { name: 'Actividad' });
    await user.click(activity);
    const options = await screen.findAllByRole('option', { name: 'Funcional' }, WAIT);
    expect(options).toHaveLength(1);
    await user.click(options[0]!);

    await user.click(within(dialog).getByRole('button', { name: 'Generar' }));
    expect(await screen.findByText('Se crearon 6 y se omitieron 0.', {}, WAIT)).toBeInTheDocument();

    const generateCall = fetchMock.mock.calls.find(
      ([input, init]) =>
        String(input).endsWith('/sessions/generate') &&
        (init?.method ?? 'GET').toUpperCase() === 'POST',
    );
    expect(JSON.parse(String(generateCall?.[1]?.body))).toMatchObject({
      activityId: FUNCIONAL_ACTIVE.id,
      capacity: 4,
    });
  });

  it('does not offer location or zone in the session form', async () => {
    stubSchedule();
    const user = userEvent.setup();
    renderSchedule();

    await findMonday();
    await user.click(screen.getByRole('button', { name: 'Nueva sesión' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByLabelText('Ubicación')).toBeNull();
    expect(within(dialog).queryByLabelText('Zona')).toBeNull();
  });

  it('refuses capacity below the booked count and leaves the session unchanged', async () => {
    const { fetchMock, sessions } = stubSchedule();
    const user = userEvent.setup();
    renderSchedule();

    const card = sessionCard(await findMonday(), 'session-1');
    await user.click(within(card).getByRole('button', { name: /^Editar/ }));

    const dialog = await screen.findByRole('dialog');
    const capacity = within(dialog).getByLabelText('Capacidad');
    await user.clear(capacity);
    await user.type(capacity, '3');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }));

    expect(
      await screen.findByText('Capacity cannot be lower than the booked count', {}, WAIT),
    ).toBeInTheDocument();
    expect(sessions[0]?.capacity).toBe(12);
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(true);
  });

  it('cancels a session with an optional reason and refreshes the week', async () => {
    const { fetchMock } = stubSchedule();
    const user = userEvent.setup();
    renderSchedule();

    const card = sessionCard(await findMonday(), 'session-1');
    await user.click(within(card).getByRole('button', { name: /^Cancelar/ }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Pilates');
    await user.type(within(dialog).getByLabelText('Motivo (opcional)'), 'Lluvia');
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar sesión' }));

    expect(await screen.findByText('Sesión cancelada.', {}, WAIT)).toBeInTheDocument();

    const deleteCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'DELETE');
    expect(String(deleteCall?.[0])).toContain('/sessions/session-1');
    expect(JSON.parse(String(deleteCall?.[1]?.body))).toEqual({ cancellationReason: 'Lluvia' });
  });

  it('reports created and skipped occurrences and stays idempotent', async () => {
    const { fetchMock } = stubSchedule();
    const user = userEvent.setup();
    renderSchedule();

    await findMonday();
    await user.click(screen.getByRole('button', { name: 'Generar semana' }));

    let dialog = await screen.findByRole('dialog');
    await chooseActivity();
    await user.click(within(dialog).getByRole('button', { name: 'Generar' }));

    expect(await screen.findByText('Se crearon 6 y se omitieron 0.', {}, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await user.click(screen.getByRole('button', { name: 'Generar semana' }));
    dialog = await screen.findByRole('dialog');
    await chooseActivity();
    await user.click(within(dialog).getByRole('button', { name: 'Generar' }));

    expect(await screen.findByText('Se crearon 0 y se omitieron 6.', {}, WAIT)).toBeInTheDocument();

    const generateCalls = fetchMock.mock.calls.filter(([input]) =>
      String(input).includes('/sessions/generate'),
    );
    expect(generateCalls).toHaveLength(2);
    expect(JSON.parse(String(generateCalls[0]?.[1]?.body))).toMatchObject({
      weekdays: [1, 3, 5],
      activityId: 'activity-1',
    });
  });

  it('pre-fills recurrence capacity and duration and keeps custom edits', async () => {
    const { fetchMock } = stubSchedule({ activities: [ACTIVITY, YOGA_ACTIVITY] });
    const user = userEvent.setup();
    renderSchedule();

    await findMonday();
    await user.click(screen.getByRole('button', { name: 'Generar semana' }));

    const dialog = await screen.findByRole('dialog');
    const activity = within(dialog).getByRole('combobox', { name: 'Actividad' });
    const capacity = within(dialog).getByLabelText('Capacidad');
    const duration = within(dialog).getByLabelText('Duración (minutos)');

    await user.click(activity);
    await user.click(await screen.findByRole('option', { name: 'Pilates' }, WAIT));
    expect(capacity).toHaveValue(12);
    expect(duration).toHaveValue(45);

    // Switching activity replaces both inherited values.
    await user.click(activity);
    await user.click(await screen.findByRole('option', { name: 'Yoga' }, WAIT));
    expect(capacity).toHaveValue(20);
    expect(duration).toHaveValue(60);

    // Manual edits survive until the next activity switch.
    await user.clear(capacity);
    await user.type(capacity, '8');
    await user.clear(duration);
    await user.type(duration, '30');
    expect(capacity).toHaveValue(8);
    expect(duration).toHaveValue(30);

    await user.click(within(dialog).getByRole('button', { name: 'Generar' }));
    expect(await screen.findByText('Se crearon 6 y se omitieron 0.', {}, WAIT)).toBeInTheDocument();

    const generateCall = fetchMock.mock.calls.find(
      ([input, init]) =>
        String(input).endsWith('/sessions/generate') &&
        (init?.method ?? 'GET').toUpperCase() === 'POST',
    );
    expect(JSON.parse(String(generateCall?.[1]?.body))).toMatchObject({
      activityId: 'activity-yoga',
      capacity: 8,
      durationMinutes: 30,
    });
  });

  it('submits an infinite recurrence with no end date', async () => {
    const { fetchMock } = stubSchedule();
    const user = userEvent.setup();
    renderSchedule();

    await findMonday();
    await user.click(screen.getByRole('button', { name: 'Generar semana' }));

    const dialog = await screen.findByRole('dialog');
    await chooseActivity();
    expect(within(dialog).getByLabelText('Hasta')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('switch', { name: 'Infinito' }));
    expect(within(dialog).queryByLabelText('Hasta')).toBeNull();
    expect(
      within(dialog).getByText('Se generan por mes automáticamente, no hace falta vigencia.'),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Generar' }));

    expect(await screen.findByText('Se crearon 6 y se omitieron 0.', {}, WAIT)).toBeInTheDocument();

    const generateCall = fetchMock.mock.calls.find(
      ([input, init]) =>
        String(input).endsWith('/sessions/generate') &&
        (init?.method ?? 'GET').toUpperCase() === 'POST',
    );
    const body = JSON.parse(String(generateCall?.[1]?.body)) as {
      activityId: string;
      from: string;
      to: string | null;
    };
    expect(body).toMatchObject({ activityId: 'activity-1', to: null });
    expect(body.from).toBe(WEEK_START);
  });

  it('still requires an end date for a finite recurrence', async () => {
    const { fetchMock } = stubSchedule();
    const user = userEvent.setup();
    renderSchedule();

    await findMonday();
    await user.click(screen.getByRole('button', { name: 'Generar semana' }));

    const dialog = await screen.findByRole('dialog');
    await chooseActivity();
    await user.clear(within(dialog).getByLabelText('Hasta'));
    await user.click(within(dialog).getByRole('button', { name: 'Generar' }));

    expect(await within(dialog).findByText('Elige una fecha de fin')).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) => String(input).endsWith('/sessions/generate') && init?.method === 'POST',
      ),
    ).toBe(false);
  });

  it('lists active recurrences and stops one after confirmation', async () => {
    const { fetchMock, rules } = stubSchedule({ rules: [makeRule()] });
    const user = userEvent.setup();
    renderSchedule(admin, '/staff/schedule/recurrences');

    const panel = await screen.findByLabelText('Recurrencias activas', {}, WAIT);
    expect(await within(panel).findByText('Pilates', {}, WAIT)).toBeInTheDocument();
    expect(
      within(panel).getByText(`Lun · Mié · Vie · 09:00 h · desde ${formatDayShort(WEEK_START)}`),
    ).toBeInTheDocument();

    await user.click(within(panel).getByRole('button', { name: 'Detener' }));

    const confirm = await screen.findByRole('dialog', { name: '¿Detener recurrencia?' });
    expect(confirm).toHaveTextContent('dejará de generar clases nuevas');
    await user.click(within(confirm).getByRole('button', { name: 'Detener' }));

    expect(await screen.findByText('Recurrencia detenida.', {}, WAIT)).toBeInTheDocument();
    expect(rules).toHaveLength(0);
    expect(await screen.findByText('No hay recurrencias activas.', {}, WAIT)).toBeInTheDocument();

    const deleteCall = fetchMock.mock.calls.find(
      ([input, init]) =>
        String(input).includes('/sessions/rules/rule-1') &&
        (init?.method ?? 'GET').toUpperCase() === 'DELETE',
    );
    expect(deleteCall).toBeDefined();
  });

  it('opens the recurrences page from a link on the Agenda', async () => {
    stubSchedule();
    const user = userEvent.setup();
    renderSchedule();

    await findMonday();
    await user.click(screen.getByRole('button', { name: 'Recurrencias activas' }));

    expect(
      await screen.findByRole('heading', { name: 'Recurrencias', level: 1 }, WAIT),
    ).toBeInTheDocument();
  });

  it('shows an empty state when there are no active recurrences', async () => {
    stubSchedule();
    renderSchedule(admin, '/staff/schedule/recurrences');

    expect(await screen.findByText('No hay recurrencias activas.', {}, WAIT)).toBeInTheDocument();
  });

  it('coach sees the same week read-only with no write actions', async () => {
    const { fetchMock } = stubSchedule();
    renderSchedule(coachUser);

    const monday = await findMonday();
    expect(within(monday).getByText('Pilates')).toBeInTheDocument();

    const sessionCall = fetchMock.mock.calls.find(([input]) =>
      String(input).includes('/sessions?'),
    );
    expect(String(sessionCall?.[0])).toContain('coachId=coach-1');

    expect(screen.queryByRole('button', { name: 'Nueva sesión' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Generar semana' })).toBeNull();
    expect(screen.queryByText('Plantilla recurrente')).toBeNull();
    expect(screen.queryByText('Recurrencias activas')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Replicar horario' })).toBeNull();
    expect(within(monday).getByRole('button', { name: /^Ver inscriptos/ })).toBeInTheDocument();
    expect(within(monday).queryByRole('button', { name: /^Editar/ })).toBeNull();
    expect(within(monday).queryByRole('button', { name: /^Cancelar/ })).toBeNull();
  });

  it('renders a forbidden state instead of the agenda on a 403', async () => {
    // A fresh Response per call: a real fetch never replays a consumed body.
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(json({ error: { code: 'FORBIDDEN', message: 'Missing role' } }, 403)),
      ),
    );
    renderSchedule();

    expect(await screen.findByText('Acceso denegado', {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /^Sesiones del/ })).toBeNull();
    expect(screen.queryByText('Sin sesiones')).toBeNull();
  });
});
