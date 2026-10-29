import { ThemeProvider } from '@mui/material/styles';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
import { AuthProvider } from '../src/features/auth/context';
import type { AuthUser } from '../src/features/auth/types';
import type { Invitation } from '../src/features/team/types';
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

/** Stateful stub for invitation and directory reads/writes. */
function stubTeam() {
  const invitations: Invitation[] = [
    {
      id: 'inv-1',
      email: 'ana@example.com',
      tenantId: 'tenant-1',
      role: 'coach',
      status: 'pending',
      expiresAt: '2026-11-01T00:00:00.000Z',
    },
  ];

  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname;
    const method = (init?.method ?? 'GET').toUpperCase();

    if (path.endsWith('/invitations') && method === 'POST') {
      const body = JSON.parse(String(init?.body)) as {
        email: string;
        role: Invitation['role'];
      };
      if (invitations.some((invitation) => invitation.email === body.email)) {
        return Promise.resolve(
          json(
            {
              error: {
                code: 'INVITATION_EXISTS',
                message: 'Invitation already exists for this email',
              },
            },
            409,
          ),
        );
      }
      const created: Invitation = {
        id: `inv-${invitations.length + 1}`,
        email: body.email,
        tenantId: 'tenant-1',
        role: body.role,
        status: 'pending',
        expiresAt: '2026-11-08T00:00:00.000Z',
      };
      invitations.push(created);
      return Promise.resolve(json({ invitation: created }, 201));
    }

    if (path.includes('/invitations/') && method === 'DELETE') {
      const id = path.split('/').at(-1);
      const index = invitations.findIndex((invitation) => invitation.id === id);
      const current = invitations.at(index);
      if (current) invitations[index] = { ...current, status: 'revoked' };
      return Promise.resolve(new Response(null, { status: 204 }));
    }

    if (path.endsWith('/invitations') && method === 'GET') {
      return Promise.resolve(json({ invitations }));
    }

    if (path.includes('/users')) {
      return Promise.resolve(json({ users: USERS }));
    }

    return Promise.resolve(json({}));
  });

  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, invitations };
}

function renderTeam() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: 0 } },
  });
  const router = createMemoryRouter(routes, { initialEntries: ['/staff/team'] });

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

async function openInvitationsTab(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
  await screen.findByRole('heading', { name: 'Equipo y Accesos' }, WAIT);
  await user.click(screen.getByRole('tab', { name: /Invitaciones/ }));
  return screen.findByRole('list', { name: 'Invitaciones' }, WAIT);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('admin team and invitations', () => {
  it('shows the access overview and lists staff without member accounts', async () => {
    stubTeam();
    const user = userEvent.setup();
    renderTeam();

    expect(
      await screen.findByRole('heading', { name: 'Equipo y Accesos' }, WAIT),
    ).toBeInTheDocument();

    await waitFor(() =>
      expect(within(screen.getByTestId('kpi-staff')).getByText('2')).toBeInTheDocument(),
    );
    expect(within(screen.getByTestId('kpi-invitations')).getByText('1')).toBeInTheDocument();
    expect(within(screen.getByTestId('kpi-roles')).getByText('2')).toBeInTheDocument();

    const staff = await screen.findByRole('list', { name: 'Equipo activo' }, WAIT);
    expect(within(staff).getByText('Admin User')).toBeInTheDocument();
    expect(within(staff).getByText('Coach Ana')).toBeInTheDocument();
    expect(within(staff).getByText('Administrador')).toBeInTheDocument();
    expect(within(staff).getByText('Coach')).toBeInTheDocument();
    expect(within(staff).queryByText('Ada Lovelace')).toBeNull();

    const invitations = await openInvitationsTab(user);
    expect(within(invitations).getByText('ana@example.com')).toBeInTheDocument();
    expect(within(invitations).getByText('Rol: Coach')).toBeInTheDocument();
    expect(within(invitations).getByText('Pendiente')).toBeInTheDocument();
    expect(within(invitations).getByText(/Vence: \d{2}\/\d{2}\/\d{4}/)).toBeInTheDocument();
  });

  it('filters both lists by search and role', async () => {
    stubTeam();
    const user = userEvent.setup();
    renderTeam();

    const staff = await screen.findByRole('list', { name: 'Equipo activo' }, WAIT);
    const search = screen.getByLabelText('Buscar por nombre, correo o rol');

    await user.type(search, 'coach');
    await waitFor(() => expect(within(staff).queryByText('Admin User')).toBeNull());
    expect(within(staff).getByText('Coach Ana')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Limpiar búsqueda' }));
    await waitFor(() => expect(within(staff).getByText('Admin User')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Coach' }));
    await waitFor(() => expect(within(staff).queryByText('Admin User')).toBeNull());
    expect(within(staff).getByText('Coach Ana')).toBeInTheDocument();

    const invitations = await openInvitationsTab(user);
    expect(within(invitations).getByText('ana@example.com')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Admin' }));
    expect(
      await screen.findByText('Ninguna invitación coincide con la búsqueda o el rol.', {}, WAIT),
    ).toBeInTheDocument();
  });

  it('invites a coach at invite time and shows the pending card', async () => {
    const { fetchMock, invitations } = stubTeam();
    const user = userEvent.setup();
    renderTeam();

    await screen.findByRole('heading', { name: 'Equipo y Accesos' }, WAIT);
    await user.click(screen.getByRole('button', { name: 'Invitar personal' }));

    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Correo'), 'newcoach@example.com');
    await user.click(within(dialog).getByRole('button', { name: 'Enviar invitación' }));

    expect(await screen.findByText('Invitación enviada.', {}, WAIT)).toBeInTheDocument();
    expect(invitations.at(-1)).toMatchObject({ email: 'newcoach@example.com', role: 'coach' });

    const postCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(String(postCall?.[1]?.body))).toEqual({
      email: 'newcoach@example.com',
      role: 'coach',
    });

    // A successful invite opens the share card; close it before reading the list.
    const cardDialog = await screen.findByRole('dialog', { name: 'Tarjeta de invitación' }, WAIT);
    await user.click(within(cardDialog).getByRole('button', { name: 'Cerrar' }));

    const invitationsList = await openInvitationsTab(user);
    expect(
      await within(invitationsList).findByText('newcoach@example.com', {}, WAIT),
    ).toBeInTheDocument();
  });

  it('never offers the super_admin role', async () => {
    stubTeam();
    const user = userEvent.setup();
    renderTeam();

    await screen.findByRole('heading', { name: 'Equipo y Accesos' }, WAIT);
    await user.click(screen.getByRole('button', { name: 'Invitar personal' }));

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('combobox', { name: 'Rol' }));

    expect(screen.queryByRole('option', { name: 'Superadministrador' })).toBeNull();
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Socio',
      'Recepción',
      'Coach',
      'Administrador',
    ]);
  });

  it('surfaces a duplicate pending invitation without closing the dialog', async () => {
    stubTeam();
    const user = userEvent.setup();
    renderTeam();

    await screen.findByRole('heading', { name: 'Equipo y Accesos' }, WAIT);
    await user.click(screen.getByRole('button', { name: 'Invitar personal' }));

    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Correo'), 'ana@example.com');
    await user.click(within(dialog).getByRole('button', { name: 'Enviar invitación' }));

    expect(
      await screen.findByText('Invitation already exists for this email', {}, WAIT),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('revokes a pending invitation after confirmation', async () => {
    const { fetchMock } = stubTeam();
    const user = userEvent.setup();
    renderTeam();

    const invitations = await openInvitationsTab(user);
    await user.click(within(invitations).getByRole('button', { name: 'Revocar' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('¿Revocar invitación?')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Revocar' }));

    expect(await screen.findByText('Invitación revocada.', {}, WAIT)).toBeInTheDocument();
    expect(await screen.findByText('Revocada', {}, WAIT)).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: 'Invitaciones' }, WAIT);
    expect(within(list).getByRole('button', { name: 'Revocar' })).toBeDisabled();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(true);
  });

  it('opens the registration share sheet from the primary action', async () => {
    stubTeam();
    const user = userEvent.setup();
    renderTeam();

    await screen.findByRole('heading', { name: 'Equipo y Accesos' }, WAIT);
    await user.click(screen.getByRole('button', { name: 'Compartir enlace de registro' }));

    expect(
      await screen.findByRole('dialog', { name: 'Compartir registro' }, WAIT),
    ).toBeInTheDocument();
  });

  it('renders a forbidden state instead of team data on a 403', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(json({ error: { code: 'FORBIDDEN', message: 'Missing role' } }, 403)),
    );
    renderTeam();

    expect(await screen.findByText('Acceso denegado', {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Equipo activo' })).toBeNull();
  });
});
