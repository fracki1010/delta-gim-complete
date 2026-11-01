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

function makeActivity(overrides: Partial<Activity> = {}): Activity {
  return {
    id: 'activity-1',
    tenantId: 'tenant-1',
    name: 'Pilates',
    category: 'other',
    durationMinutes: 45,
    defaultCapacity: 12,
    defaultCoachId: null,
    color: '#FF6B00',
    creditCost: null,
    creditKind: 'general',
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
    coachId: null,
    coach: null,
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

/** Stateful fetch stub for the catalog and agenda endpoints used by the page. */
function stubCatalog(initial: Activity[], sessions: Session[] = []) {
  const activities = [...initial];
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const method = (init?.method ?? 'GET').toUpperCase();

    if (url.pathname.endsWith('/sessions') && method === 'GET') {
      return Promise.resolve(json({ sessions }));
    }

    if (url.pathname.includes('/activities')) {
      if (method === 'POST') {
        const body = JSON.parse(String(init?.body)) as Partial<Activity>;
        const created = makeActivity({
          ...body,
          id: `activity-${activities.length + 1}`,
          name: body.name ?? 'Untitled',
          isActive: true,
        });
        activities.push(created);
        return Promise.resolve(json({ activity: created }, 201));
      }
      if (method === 'PATCH') {
        const id = url.pathname.split('/').pop();
        const index = activities.findIndex((activity) => activity.id === id);
        const current = activities.at(index);
        if (!current) return Promise.resolve(json({ activity: null }, 404));
        const body = JSON.parse(String(init?.body)) as Partial<Activity>;
        const updated: Activity = { ...current, ...body, id: current.id };
        activities[index] = updated;
        return Promise.resolve(json({ activity: updated }));
      }
      if (method === 'DELETE') {
        const id = url.pathname.split('/').pop();
        const index = activities.findIndex((activity) => activity.id === id);
        const current = activities.at(index);
        if (current) {
          activities[index] = { ...current, isActive: false };
        }
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      const includeInactive = url.searchParams.get('includeInactive') === 'true';
      return Promise.resolve(
        json({
          activities: includeInactive
            ? activities
            : activities.filter((activity) => activity.isActive),
        }),
      );
    }

    return Promise.resolve(json({}));
  });

  vi.stubGlobal('fetch', fetchMock);
  return { activities, fetchMock };
}

function renderActivities() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: 0 } },
  });
  const router = createMemoryRouter(routes, { initialEntries: ['/staff/activities'] });

  return {
    router,
    ...render(
      <ThemeProvider theme={theme} defaultMode="dark">
        <QueryClientProvider client={queryClient}>
          <AuthProvider initialUser={admin}>
            <RouterProvider router={router} />
          </AuthProvider>
        </QueryClientProvider>
      </ThemeProvider>,
    ),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('staff activity catalog', () => {
  it('shows the header metrics and reveals inactive templates with their styling', async () => {
    stubCatalog([
      makeActivity({ id: 'active-a', name: 'Cross training', category: 'cross' }),
      makeActivity({ id: 'active-b', name: 'Pilates', defaultCapacity: 12 }),
      makeActivity({ id: 'inactive', name: 'Old cycle', category: 'cycle', isActive: false }),
    ]);
    const user = userEvent.setup();
    renderActivities();

    expect(await screen.findByRole('heading', { name: 'Actividades' }, WAIT)).toBeInTheDocument();
    expect(screen.getByText('STAFF')).toBeInTheDocument();
    expect(await screen.findByText('2 activas', {}, WAIT)).toBeInTheDocument();

    expect(
      within(screen.getByRole('group', { name: 'Total plantillas' })).getByText('2'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('group', { name: 'Capacidad total' })).getByText('24'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('group', { name: 'Ocupación media' })).getByText('—'),
    ).toBeInTheDocument();

    const card = screen.getByRole('article', { name: 'Cross training' });
    expect(within(card).getByText('Activa')).toBeInTheDocument();
    expect(within(card).getByText('Sin sesiones esta semana')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: /Horarios/ })).toHaveAttribute(
      'href',
      '/staff/schedule',
    );

    expect(screen.queryByRole('article', { name: 'Old cycle' })).toBeNull();

    await user.click(screen.getByRole('switch', { name: 'Mostrar inactivas' }));

    const inactiveCard = await screen.findByRole('article', { name: 'Old cycle' }, WAIT);
    expect(within(inactiveCard).getByText('Inactiva')).toBeInTheDocument();
    expect(within(inactiveCard).getByRole('button', { name: 'Reactivar' })).toBeInTheDocument();
    expect(screen.getByText('Old cycle')).toHaveStyle({ textDecoration: 'line-through' });
  });

  it('filters by accent-insensitive name search', async () => {
    stubCatalog([
      makeActivity({ id: 'activity-1', name: 'Pilátes' }),
      makeActivity({ id: 'activity-2', name: 'Cross training', category: 'cross' }),
    ]);
    const user = userEvent.setup();
    renderActivities();

    await screen.findByRole('article', { name: 'Pilátes' }, WAIT);
    const search = screen.getByRole('textbox', { name: 'Buscar actividades' });

    await user.type(search, 'pilates');
    await waitFor(() =>
      expect(screen.queryByRole('article', { name: 'Cross training' })).toBeNull(),
    );
    expect(screen.getByRole('article', { name: 'Pilátes' })).toBeInTheDocument();

    await user.clear(search);
    await user.type(search, 'cross');
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Pilátes' })).toBeNull());
    expect(screen.getByRole('article', { name: 'Cross training' })).toBeInTheDocument();
  });

  it('filters with category pills and shows per-category counts', async () => {
    stubCatalog([
      makeActivity({ id: 'a1', name: 'Cross training', category: 'cross' }),
      makeActivity({ id: 'a2', name: 'Spinning', category: 'cycle' }),
      makeActivity({ id: 'a3', name: 'Cycling', category: 'cycle' }),
      makeActivity({ id: 'a4', name: 'Pilates', category: 'other' }),
    ]);
    const user = userEvent.setup();
    renderActivities();

    await screen.findByRole('article', { name: 'Cross training' }, WAIT);
    expect(screen.getByRole('button', { name: 'Todas (4)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cross (1)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cycle (2)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Otras (1)' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cycle (2)' }));
    expect(screen.getByRole('article', { name: 'Spinning' })).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Cycling' })).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Cross training' })).toBeNull();
    expect(screen.queryByRole('article', { name: 'Pilates' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Todas (4)' }));
    expect(screen.getByRole('article', { name: 'Cross training' })).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Pilates' })).toBeInTheDocument();
  });

  it('offers every activity category in the pills and the form select', async () => {
    stubCatalog([makeActivity({ id: 'a1', name: 'Sentadillas', category: 'strength' })]);
    const user = userEvent.setup();
    renderActivities();

    await screen.findByRole('article', { name: 'Sentadillas' }, WAIT);
    expect(screen.getByRole('button', { name: 'Fuerza (1)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cardio (0)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Funcional (0)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Flexibilidad (0)' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Nueva actividad' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('combobox', { name: 'Categoría' }));

    for (const label of [
      'Cross',
      'Cycle',
      'Fuerza',
      'Cardio',
      'Funcional',
      'Flexibilidad',
      'Otras',
    ]) {
      expect(await screen.findByRole('option', { name: label })).toBeInTheDocument();
    }
  });

  it('sends the selected color, icon and category when creating', async () => {
    const { fetchMock } = stubCatalog([]);
    const user = userEvent.setup();
    renderActivities();

    await screen.findByText('No hay actividades activas. Crea una para empezar.', {}, WAIT);
    await user.click(screen.getByRole('button', { name: 'Nueva actividad' }));
    const dialog = await screen.findByRole('dialog');

    await user.type(within(dialog).getByLabelText('Nombre'), 'Aqua');
    await user.click(within(dialog).getByRole('combobox', { name: 'Categoría' }));
    await user.click(await screen.findByRole('option', { name: 'Cardio' }));

    const blue = within(dialog).getByRole('button', { name: 'Azul (#2196F3)' });
    await user.click(blue);
    expect(blue).toHaveAttribute('aria-pressed', 'true');

    const pool = within(dialog).getByRole('button', { name: 'Natación' });
    expect(pool).toHaveAttribute('aria-pressed', 'false');
    await user.click(pool);
    expect(pool).toHaveAttribute('aria-pressed', 'true');

    await user.click(within(dialog).getByRole('button', { name: 'Crear actividad' }));

    expect(await screen.findByRole('article', { name: 'Aqua' }, WAIT)).toBeInTheDocument();
    const postCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(String(postCall?.[1]?.body))).toMatchObject({
      name: 'Aqua',
      category: 'cardio',
      color: '#2196F3',
      icon: 'pool',
    });
  });

  it('validates a custom hex color typed into the fallback input', async () => {
    const { fetchMock } = stubCatalog([]);
    const user = userEvent.setup();
    renderActivities();

    await screen.findByText('No hay actividades activas. Crea una para empezar.', {}, WAIT);
    await user.click(screen.getByRole('button', { name: 'Nueva actividad' }));
    const dialog = await screen.findByRole('dialog');

    await user.type(within(dialog).getByLabelText('Nombre'), 'Aqua');
    const hexInput = within(dialog).getByLabelText('Color personalizado');
    await user.clear(hexInput);
    await user.type(hexInput, 'azul');
    await user.click(within(dialog).getByRole('button', { name: 'Crear actividad' }));

    expect(within(dialog).getByText('Usa un color #RRGGBB')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });

  it('renders the stored color and icon on the catalog card', async () => {
    stubCatalog([
      makeActivity({ id: 'a1', name: 'Aqua', category: 'cardio', color: '#2196F3', icon: 'pool' }),
    ]);
    renderActivities();

    const card = await screen.findByRole('article', { name: 'Aqua' }, WAIT);
    expect(within(card).getByText('Cardio')).toBeInTheDocument();
    expect(within(card).getByText('pool')).toBeInTheDocument();
  });

  it('does not offer location or zone in the activity form', async () => {
    const { fetchMock } = stubCatalog([]);
    const user = userEvent.setup();
    renderActivities();

    await screen.findByText('No hay actividades activas. Crea una para empezar.', {}, WAIT);
    await user.click(screen.getByRole('button', { name: 'Nueva actividad' }));
    const dialog = await screen.findByRole('dialog');

    expect(within(dialog).queryByLabelText('Ubicación')).toBeNull();
    expect(within(dialog).queryByLabelText('Zona')).toBeNull();

    await user.type(within(dialog).getByLabelText('Nombre'), 'Pilates');
    await user.click(within(dialog).getByRole('button', { name: 'Crear actividad' }));

    await screen.findByRole('article', { name: 'Pilates' }, WAIT);
    const postCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    const payload = JSON.parse(String(postCall?.[1]?.body)) as Record<string, unknown>;
    expect(payload).not.toHaveProperty('location');
    expect(payload).not.toHaveProperty('zone');
  });

  it('creates a valid activity and refreshes the catalog without reloading', async () => {
    const { fetchMock } = stubCatalog([]);
    const user = userEvent.setup();
    renderActivities();

    expect(
      await screen.findByText('No hay actividades activas. Crea una para empezar.', {}, WAIT),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Nueva actividad' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Nombre'), 'Pilates');
    await user.click(within(dialog).getByRole('button', { name: 'Crear actividad' }));

    expect(await screen.findByRole('article', { name: 'Pilates' }, WAIT)).toBeInTheDocument();
    expect(screen.getByText('Actividad creada.')).toBeInTheDocument();

    const postCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(postCall).toBeTruthy();
    expect(JSON.parse(String(postCall?.[1]?.body))).toMatchObject({
      name: 'Pilates',
      category: 'cross',
      durationMinutes: 45,
      defaultCapacity: 12,
    });
  });

  it('shows the explicit credit cost on the card when set', async () => {
    stubCatalog([makeActivity({ id: 'a1', name: 'Pilates', creditCost: 2 })]);
    renderActivities();

    const card = await screen.findByRole('article', { name: 'Pilates' }, WAIT);
    expect(within(card).getByText('2 créditos por clase')).toBeInTheDocument();
  });

  it('creates an activity with an explicit credit cost', async () => {
    const { fetchMock } = stubCatalog([]);
    const user = userEvent.setup();
    renderActivities();

    await screen.findByText('No hay actividades activas. Crea una para empezar.', {}, WAIT);
    await user.click(screen.getByRole('button', { name: 'Nueva actividad' }));
    const dialog = await screen.findByRole('dialog');

    await user.type(within(dialog).getByLabelText('Nombre'), 'Pilates');
    const creditCost = within(dialog).getByLabelText('Costo en créditos');
    await user.type(creditCost, '3');
    await user.click(within(dialog).getByRole('button', { name: 'Crear actividad' }));

    expect(await screen.findByRole('article', { name: 'Pilates' }, WAIT)).toBeInTheDocument();
    const postCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(String(postCall?.[1]?.body))).toMatchObject({ creditCost: 3 });
  });

  it('leaves the credit cost empty to inherit the tenant default', async () => {
    const { fetchMock } = stubCatalog([]);
    const user = userEvent.setup();
    renderActivities();

    await screen.findByText('No hay actividades activas. Crea una para empezar.', {}, WAIT);
    await user.click(screen.getByRole('button', { name: 'Nueva actividad' }));
    const dialog = await screen.findByRole('dialog');

    await user.type(within(dialog).getByLabelText('Nombre'), 'Pilates');
    await user.click(within(dialog).getByRole('button', { name: 'Crear actividad' }));

    await screen.findByRole('article', { name: 'Pilates' }, WAIT);
    const postCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(String(postCall?.[1]?.body))).toMatchObject({ creditCost: null });
  });

  it('creates a personalized activity and marks its card', async () => {
    const { fetchMock } = stubCatalog([]);
    const user = userEvent.setup();
    renderActivities();

    await screen.findByText('No hay actividades activas. Crea una para empezar.', {}, WAIT);
    await user.click(screen.getByRole('button', { name: 'Nueva actividad' }));
    const dialog = await screen.findByRole('dialog');

    await user.type(within(dialog).getByLabelText('Nombre'), 'Personal trainer');
    await user.click(within(dialog).getByRole('combobox', { name: 'Tipo de crédito' }));
    await user.click(await screen.findByRole('option', { name: 'Personalizado' }));
    await user.click(within(dialog).getByRole('button', { name: 'Crear actividad' }));

    const card = await screen.findByRole('article', { name: 'Personal trainer' }, WAIT);
    expect(within(card).getByText('Personalizado')).toBeInTheDocument();

    const postCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(String(postCall?.[1]?.body))).toMatchObject({
      name: 'Personal trainer',
      creditKind: 'personal',
    });
  });

  it('blocks submission when duration is below one', async () => {
    const { fetchMock } = stubCatalog([]);
    const user = userEvent.setup();
    renderActivities();

    await screen.findByText('No hay actividades activas. Crea una para empezar.', {}, WAIT);
    await user.click(screen.getByRole('button', { name: 'Nueva actividad' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Nombre'), 'Pilates');
    const duration = within(dialog).getByLabelText('Duración (minutos)');
    await user.clear(duration);
    await user.type(duration, '0');
    await user.click(within(dialog).getByRole('button', { name: 'Crear actividad' }));

    expect(
      within(dialog).getByText('La duración debe ser un número entero de al menos 1'),
    ).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });

  it('edits an existing template through the same dialog', async () => {
    const { fetchMock } = stubCatalog([makeActivity({ id: 'activity-1', name: 'Pilates' })]);
    const user = userEvent.setup();
    renderActivities();

    const card = await screen.findByRole('article', { name: 'Pilates' }, WAIT);
    await user.click(within(card).getByRole('button', { name: 'Editar' }));

    const dialog = await screen.findByRole('dialog');
    const nameField = within(dialog).getByLabelText('Nombre');
    await user.clear(nameField);
    await user.type(nameField, 'Reformer');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByRole('article', { name: 'Reformer' }, WAIT)).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(true);
  });

  it('requires confirmation before deactivating and preserves other templates', async () => {
    const { fetchMock } = stubCatalog([
      makeActivity({ id: 'activity-1', name: 'Pilates' }),
      makeActivity({ id: 'activity-2', name: 'Cross training', category: 'cross' }),
    ]);
    const user = userEvent.setup();
    renderActivities();

    const card = await screen.findByRole('article', { name: 'Pilates' }, WAIT);
    await user.click(within(card).getByRole('button', { name: 'Desactivar' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('¿Desactivar actividad?')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Desactivar' }));

    expect(await screen.findByText('Actividad desactivada.', {}, WAIT)).toBeInTheDocument();
    expect(
      await screen.findByRole('article', { name: 'Cross training' }, WAIT),
    ).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(true);
  });

  it('reactivates an inactive template', async () => {
    const { fetchMock } = stubCatalog([
      makeActivity({ id: 'activity-1', name: 'Old cycle', category: 'cycle', isActive: false }),
    ]);
    const user = userEvent.setup();
    renderActivities();

    await user.click(await screen.findByRole('switch', { name: 'Mostrar inactivas' }, WAIT));
    const card = await screen.findByRole('article', { name: 'Old cycle' }, WAIT);
    await user.click(within(card).getByRole('button', { name: 'Reactivar' }));

    expect(await screen.findByText('Actividad reactivada.', {}, WAIT)).toBeInTheDocument();
    const patchCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(patchCall).toBeTruthy();
    expect(JSON.parse(String(patchCall?.[1]?.body))).toMatchObject({ isActive: true });
  });

  it('derives weekly session counts and occupancy from the agenda', async () => {
    stubCatalog(
      [
        makeActivity({ id: 'activity-1', name: 'Pilates', defaultCapacity: 12 }),
        makeActivity({
          id: 'activity-2',
          name: 'Cross training',
          category: 'cross',
          defaultCapacity: 10,
        }),
      ],
      [
        makeSession({ id: 's1', activityId: 'activity-1', bookedCount: 6, capacity: 12 }),
        makeSession({ id: 's2', activityId: 'activity-1', bookedCount: 6, capacity: 12 }),
        makeSession({ id: 's3', activityId: 'activity-2', bookedCount: 2, capacity: 10 }),
      ],
    );
    renderActivities();

    const pilates = await screen.findByRole('article', { name: 'Pilates' }, WAIT);
    expect(
      within(screen.getByRole('group', { name: 'Ocupación media' })).getByText('41%'),
    ).toBeInTheDocument();
    expect(within(pilates).getByText('2 sesiones esta semana')).toBeInTheDocument();
    expect(
      within(pilates).getByRole('progressbar', { name: 'Ocupación de Pilates' }),
    ).toHaveAttribute('aria-valuenow', '50');

    const cross = screen.getByRole('article', { name: 'Cross training' });
    expect(within(cross).getByText('1 sesión esta semana')).toBeInTheDocument();
    expect(
      within(cross).getByRole('progressbar', { name: 'Ocupación de Cross training' }),
    ).toHaveAttribute('aria-valuenow', '20');
  });

  it('renders a forbidden state instead of data on a 403', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(json({ error: { code: 'FORBIDDEN', message: 'Missing role' } }, 403)),
    );
    renderActivities();

    expect(await screen.findByText('Acceso denegado', {}, WAIT)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
    expect(screen.queryByRole('article')).toBeNull();
  });
});
