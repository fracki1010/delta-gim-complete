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
import { startOfWeek } from '../src/features/booking/lib/dates';
import type { Session } from '../src/features/sessions/types';
import type { UserSummary } from '../src/features/users/types';
import { theme } from '../src/theme/theme';

const WAIT = { timeout: 5_000 } as const;
const WEEK_START = startOfWeek();

const admin: AuthUser = {
  id: 'user-admin',
  email: 'admin@example.com',
  displayName: 'Admin',
  avatarUrl: null,
  roles: ['admin'],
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

const ACTIVITY: Activity = {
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

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** Stateful stub for the schedule, recurrence and catalog endpoints. */
function stubSchedule() {
  const sessions: Session[] = [
    makeSession(),
    makeSession({
      id: 'session-2',
      startAt: `${WEEK_START}T18:00:00.000Z`,
      endAt: `${WEEK_START}T18:45:00.000Z`,
      status: 'cancelled',
      cancelledAt: '2026-01-02T00:00:00.000Z',
    }),
  ];
  let generated = false;

  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname;
    const method = (init?.method ?? 'GET').toUpperCase();

    if (path.endsWith('/sessions/generate') && method === 'POST') {
      const body = JSON.parse(String(init?.body)) as { weekdays: number[] };
      const result = generated
        ? { created: 0, skipped: 6, sessions: [] }
        : { created: 6, skipped: 0, sessions: [] };
      generated = true;
      return Promise.resolve(json({ ...result, weekdays: body.weekdays }));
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
      return Promise.resolve(json({ activities: [ACTIVITY] }));
    }

    if (path.includes('/users')) {
      return Promise.resolve(json({ users: [COACH] }));
    }

    return Promise.resolve(json({}));
  });

  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, sessions };
}

function renderSchedule() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: 0 } },
  });
  const router = createMemoryRouter(routes, { initialEntries: ['/staff/schedule'] });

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

function scheduleRows(): HTMLElement[] {
  const table = screen.getByRole('table', { name: 'Horario semanal' });
  return within(table).getAllByRole('row').slice(1);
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
  it('lists the week in start order and hides cancelled sessions by default', async () => {
    stubSchedule();
    const user = userEvent.setup();
    renderSchedule();

    expect(await screen.findByText('Pilates', {}, WAIT)).toBeInTheDocument();
    expect(scheduleRows()).toHaveLength(1);

    await user.click(screen.getByRole('switch', { name: 'Mostrar canceladas' }));

    expect(await screen.findByText('Cancelada', {}, WAIT)).toBeInTheDocument();
    const rows = scheduleRows();
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Pilates');
    expect(rows[1]).toHaveTextContent('Pilates');
  });

  it('creates a one-off session and refreshes the week', async () => {
    const { fetchMock } = stubSchedule();
    const user = userEvent.setup();
    renderSchedule();

    await screen.findByText('Pilates', {}, WAIT);
    await user.click(screen.getByRole('button', { name: 'Nueva sesión' }));

    const dialog = await screen.findByRole('dialog');
    const activity = within(dialog).getByRole('combobox', { name: 'Actividad' });
    await user.click(activity);
    await user.click(await screen.findByRole('option', { name: 'Pilates' }, WAIT));
    await user.type(within(dialog).getByLabelText('Capacidad'), '10');
    await user.click(within(dialog).getByRole('button', { name: 'Crear sesión' }));

    expect(await screen.findByText('Sesión creada.', {}, WAIT)).toBeInTheDocument();

    const postCall = fetchMock.mock.calls.find(
      ([input, init]) =>
        String(input).endsWith('/sessions') && (init?.method ?? 'GET').toUpperCase() === 'POST',
    );
    expect(JSON.parse(String(postCall?.[1]?.body))).toMatchObject({
      activityId: 'activity-1',
      capacity: 10,
    });
  });

  it('refuses capacity below the booked count and leaves the session unchanged', async () => {
    const { fetchMock, sessions } = stubSchedule();
    const user = userEvent.setup();
    renderSchedule();

    await screen.findByText('Pilates', {}, WAIT);
    await user.click(
      within(scheduleRows()[0] as HTMLElement).getByRole('button', { name: 'Editar' }),
    );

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

  it('reports created and skipped occurrences and stays idempotent', async () => {
    const { fetchMock } = stubSchedule();
    const user = userEvent.setup();
    renderSchedule();

    await screen.findByText('Pilates', {}, WAIT);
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

  it('renders a forbidden state instead of the schedule on a 403', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(json({ error: { code: 'FORBIDDEN', message: 'Missing role' } }, 403)),
    );
    renderSchedule();

    expect(await screen.findByText('Acceso denegado', {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Horario semanal' })).toBeNull();
  });
});
