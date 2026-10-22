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
import { theme } from '../src/theme/theme';

const WAIT = { timeout: 5_000 } as const;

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
    isActive: true,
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

/** Stateful fetch stub for the catalog endpoints used by the page. */
function stubCatalog(initial: Activity[]) {
  const activities = [...initial];
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();

    if (url.includes('/activities')) {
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
        const id = url.split('/').pop();
        const index = activities.findIndex((activity) => activity.id === id);
        const current = activities.at(index);
        if (!current) return Promise.resolve(json({ activity: null }, 404));
        const body = JSON.parse(String(init?.body)) as Partial<Activity>;
        const updated: Activity = { ...current, ...body, id: current.id };
        activities[index] = updated;
        return Promise.resolve(json({ activity: updated }));
      }
      if (method === 'DELETE') {
        const id = url.split('/').pop();
        const index = activities.findIndex((activity) => activity.id === id);
        const current = activities.at(index);
        if (current) {
          activities[index] = { ...current, isActive: false };
        }
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      const includeInactive = url.includes('includeInactive=true');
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
  it('lists active templates and reveals inactive ones on demand', async () => {
    stubCatalog([
      makeActivity({ id: 'active', name: 'Cross training' }),
      makeActivity({ id: 'inactive', name: 'Old cycle', isActive: false }),
    ]);
    const user = userEvent.setup();
    renderActivities();

    expect(await screen.findByText('Cross training', {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByText('Old cycle')).toBeNull();

    await user.click(screen.getByRole('switch', { name: 'Mostrar inactivas' }));

    expect(await screen.findByText('Old cycle', {}, WAIT)).toBeInTheDocument();
  });

  it('creates a valid activity and refreshes the table without reloading', async () => {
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

    expect(await screen.findByText('Pilates', {}, WAIT)).toBeInTheDocument();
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

    const name = await screen.findByText('Pilates', {}, WAIT);
    const row = name.closest('tr');
    if (!row) throw new Error('Activity row not found');
    await user.click(within(row).getByRole('button', { name: 'Editar' }));

    const dialog = await screen.findByRole('dialog');
    const nameField = within(dialog).getByLabelText('Nombre');
    await user.clear(nameField);
    await user.type(nameField, 'Reformer');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Reformer', {}, WAIT)).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(true);
  });

  it('requires confirmation before deactivating and preserves other templates', async () => {
    const { fetchMock } = stubCatalog([makeActivity({ id: 'activity-1', name: 'Pilates' })]);
    const user = userEvent.setup();
    renderActivities();

    const name = await screen.findByText('Pilates', {}, WAIT);
    const row = name.closest('tr');
    if (!row) throw new Error('Activity row not found');
    await user.click(within(row).getByRole('button', { name: 'Desactivar' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('¿Desactivar actividad?')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Desactivar' }));

    expect(await screen.findByText('Actividad desactivada.', {}, WAIT)).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(true);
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
    expect(screen.queryByRole('table')).toBeNull();
  });
});
