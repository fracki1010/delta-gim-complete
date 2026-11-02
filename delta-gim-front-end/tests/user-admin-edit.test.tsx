import { ThemeProvider } from '@mui/material/styles';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../src/features/auth/context';
import type { AuthUser } from '../src/features/auth/types';
import { TeamPage } from '../src/features/staff/pages/TeamPage';
import type { UserSummary } from '../src/features/users/types';
import { EMPTY_PROFILE } from './utils/userProfile';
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

const coach: AuthUser = {
  id: 'coach-1',
  email: 'ana@example.com',
  displayName: 'Coach Ana',
  avatarUrl: null,
  roles: ['coach'],
  tenantId: 'tenant-1',
  status: 'active',
};

const USERS: readonly UserSummary[] = [
  {
    ...EMPTY_PROFILE,
    id: 'user-admin',
    name: 'Admin User',
    email: 'boss@example.com',
    roles: ['admin'],
    status: 'active',
  },
  {
    ...EMPTY_PROFILE,
    id: 'coach-1',
    name: 'Coach Ana',
    email: 'ana@example.com',
    roles: ['coach'],
    status: 'active',
  },
  {
    ...EMPTY_PROFILE,
    id: 'root-1',
    name: 'Root User',
    email: 'root@example.com',
    roles: ['super_admin'],
    status: 'active',
  },
  {
    ...EMPTY_PROFILE,
    id: 'member-1',
    name: 'Ada Lovelace',
    email: 'ada@example.com',
    roles: ['member'],
    status: 'active',
  },
];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

interface PatchFailure {
  readonly status: number;
  readonly body: unknown;
}

/** Stateful stub for the team directory and user PATCH updates. */
function stubTeam(patchFailure?: PatchFailure) {
  const users: UserSummary[] = USERS.map((user) => ({ ...user, roles: [...user.roles] }));

  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname;
    const method = (init?.method ?? 'GET').toUpperCase();

    if (path.endsWith('/invitations') && method === 'GET') {
      return Promise.resolve(json({ invitations: [] }));
    }

    if (path.includes('/users/') && method === 'PATCH') {
      if (patchFailure) {
        return Promise.resolve(json(patchFailure.body, patchFailure.status));
      }

      const id = path.split('/').at(-1);
      const body = JSON.parse(String(init?.body)) as Partial<UserSummary>;
      const index = users.findIndex((user) => user.id === id);
      const current = users.at(index);
      if (index < 0 || !current) {
        return Promise.resolve(
          json({ error: { code: 'USER_NOT_FOUND', message: 'Usuario no encontrado' } }, 404),
        );
      }

      users[index] = { ...current, ...body };
      return Promise.resolve(json({ user: users[index] }));
    }

    if (path.endsWith('/users') && method === 'GET') {
      return Promise.resolve(json({ users }));
    }

    return Promise.resolve(json({}));
  });

  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, users };
}

function renderTeam(actor: AuthUser = admin) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: 0 } },
  });

  return render(
    <ThemeProvider theme={theme} defaultMode="dark">
      <QueryClientProvider client={queryClient}>
        <AuthProvider initialUser={actor}>
          <TeamPage />
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

async function openCoachEditor(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
  const list = await screen.findByRole('list', { name: 'Equipo activo' }, WAIT);
  const card = within(list).getByText('Coach Ana').closest('li');
  await user.click(within(card as HTMLElement).getByRole('button', { name: 'Editar permisos' }));
  return screen.findByRole('dialog');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('admin user editing', () => {
  it('opens the edit dialog prefilled with the current roles and status', async () => {
    stubTeam();
    const user = userEvent.setup();
    renderTeam();

    const dialog = await openCoachEditor(user);

    expect(within(dialog).getByText('Editar a Coach Ana')).toBeInTheDocument();
    expect(within(dialog).getByRole('combobox', { name: 'Roles' })).toHaveTextContent('Coach');
    expect(within(dialog).getByRole('combobox', { name: 'Estado' })).toHaveTextContent('Activo');
  });

  it('sends the edited roles and status and refreshes the directory', async () => {
    const { fetchMock } = stubTeam();
    const user = userEvent.setup();
    renderTeam();

    const dialog = await openCoachEditor(user);
    await user.click(within(dialog).getByRole('combobox', { name: 'Estado' }));
    await user.click(await screen.findByRole('option', { name: 'Deshabilitado' }));
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Usuario actualizado.', {}, WAIT)).toBeInTheDocument();

    const patchCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(JSON.parse(String(patchCall?.[1]?.body))).toEqual({
      roles: ['coach'],
      status: 'disabled',
    });

    await waitFor(() => {
      const card = screen.getByText('Coach Ana').closest('li');
      expect(within(card as HTMLElement).getByText('Deshabilitado')).toBeInTheDocument();
    });
  });

  it('never offers edit actions for super_admin users or the current actor', async () => {
    stubTeam();
    renderTeam();

    const list = await screen.findByRole('list', { name: 'Equipo activo' }, WAIT);

    const rootCard = within(list).getByText('Root User').closest('li') as HTMLElement;
    expect(within(rootCard).queryByRole('button', { name: 'Editar permisos' })).toBeNull();
    expect(
      within(rootCard).getByText('No se puede editar a un superadministrador'),
    ).toBeInTheDocument();

    const selfCard = within(list).getByText('Admin User').closest('li') as HTMLElement;
    expect(within(selfCard).queryByRole('button', { name: 'Editar permisos' })).toBeNull();
    expect(within(selfCard).getByText('No puedes editar tu propia cuenta')).toBeInTheDocument();
  });

  it('keeps the dialog open and shows the API error when saving fails', async () => {
    stubTeam({
      status: 403,
      body: {
        error: { code: 'USER_PROTECTED', message: 'No se puede editar a un superadministrador' },
      },
    });
    const user = userEvent.setup();
    renderTeam();

    const dialog = await openCoachEditor(user);
    await user.click(within(dialog).getByRole('button', { name: 'Guardar cambios' }));

    expect(
      await within(dialog).findByText('No se puede editar a un superadministrador', {}, WAIT),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('finds a member-only user, prefills their roles and refreshes after promotion', async () => {
    const { fetchMock } = stubTeam();
    const user = userEvent.setup();
    renderTeam();

    await screen.findByRole('heading', { name: 'Equipo y Accesos' }, WAIT);
    await user.click(screen.getByRole('button', { name: 'Asignar rol' }));

    const picker = await screen.findByRole('dialog', { name: 'Asignar rol' }, WAIT);
    await user.type(within(picker).getByLabelText('Buscar usuario'), 'ada');

    const results = await screen.findByRole('list', { name: 'Usuarios encontrados' }, WAIT);
    expect(within(results).getByText('Ada Lovelace')).toBeInTheDocument();
    // The actor and the bootstrap superadmin are never offered.
    expect(within(results).queryByText('Admin User')).toBeNull();
    expect(within(results).queryByText('Root User')).toBeNull();

    await user.click(within(results).getByRole('button', { name: /Ada Lovelace/ }));
    // Let the picker finish its exit before the shared editor takes focus.
    await waitFor(() =>
      expect(
        screen.queryByText(
          'Busca a cualquier persona del gimnasio por nombre o correo y ajusta sus roles.',
        ),
      ).toBeNull(),
    );

    const dialog = await screen.findByRole('dialog', { name: 'Editar a Ada Lovelace' }, WAIT);
    expect(within(dialog).getByRole('combobox', { name: 'Roles' })).toHaveTextContent('Socio');

    await user.click(within(dialog).getByRole('combobox', { name: 'Roles' }));
    await user.click(await screen.findByRole('option', { name: 'Administrador' }));
    // A multiple select keeps its menu open; close it before saving.
    await user.keyboard('{Escape}');
    await user.click(await screen.findByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Usuario actualizado.', {}, WAIT)).toBeInTheDocument();

    const patchCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(JSON.parse(String(patchCall?.[1]?.body))).toEqual({
      roles: ['member', 'admin'],
      status: 'active',
    });

    await waitFor(() =>
      expect(within(screen.getByTestId('kpi-staff')).getByText('4')).toBeInTheDocument(),
    );
    const staff = await screen.findByRole('list', { name: 'Equipo activo' }, WAIT);
    expect(within(staff).getByText('Ada Lovelace')).toBeInTheDocument();
  });

  it('hides the role assignment action from staff without admin rights', async () => {
    stubTeam();
    renderTeam(coach);

    await screen.findByRole('heading', { name: 'Equipo y Accesos' }, WAIT);
    expect(screen.queryByRole('button', { name: 'Asignar rol' })).toBeNull();
  });
});
