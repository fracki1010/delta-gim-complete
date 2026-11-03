import { ThemeProvider } from '@mui/material/styles';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
import { AuthProvider } from '../src/features/auth/context';
import type { AuthUser, Role } from '../src/features/auth/types';
import { createQueryClient } from '../src/lib/query-client';
import { theme } from '../src/theme/theme';

function staffUser(role: Role): AuthUser {
  return {
    id: `user-${role}`,
    email: `${role}@example.com`,
    displayName: role,
    avatarUrl: null,
    roles: [role],
    tenantId: 'tenant-1',
    status: 'active',
  };
}

function renderAs(path: string, user: AuthUser) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });

  return {
    router,
    ...render(
      <ThemeProvider theme={theme} defaultMode="dark">
        <QueryClientProvider client={createQueryClient()}>
          <AuthProvider initialUser={user}>
            <RouterProvider router={router} />
          </AuthProvider>
        </QueryClientProvider>
      </ThemeProvider>,
    ),
  };
}

function renderStaff(path: string, role: Role) {
  return renderAs(path, staffUser(role));
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** jsdom has no matchMedia; the stub fakes a desktop viewport for MUI queries. */
function stubDesktopViewport() {
  vi.stubGlobal(
    'matchMedia',
    (query: string): MediaQueryList =>
      ({
        matches: true,
        media: query,
        onchange: null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
}

/** Empty member and staff payloads so the lazy routes resolve without a network. */
function stubStaffData() {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost');
    if (url.pathname.includes('/bookings')) return Promise.resolve(json({ bookings: [] }));
    if (url.pathname.includes('/waitlist')) return Promise.resolve(json({ waitlist: [] }));
    if (url.pathname.includes('/sessions')) return Promise.resolve(json({ sessions: [] }));
    if (url.pathname.includes('/activities')) return Promise.resolve(json({ activities: [] }));
    if (url.pathname.includes('/users')) return Promise.resolve(json({ users: [] }));
    return Promise.resolve(json({}));
  });

  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock };
}

/** Staff app bar: the banner that hosts the account menu and destination subtitle. */
function getStaffHeader(): HTMLElement {
  const header = screen
    .getAllByRole('banner')
    .find((candidate) => within(candidate).queryByRole('button', { name: 'Menú de cuenta' }));

  if (!header) {
    throw new Error('Staff app bar not found');
  }

  return header;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('staff shell', () => {
  it('lands an admin on the catalog and lists every admin destination', async () => {
    stubStaffData();
    renderStaff('/staff', 'admin');

    expect(await screen.findByRole('heading', { name: 'Actividades' })).toBeInTheDocument();

    const navigation = await screen.findByRole('navigation', { name: 'Destinos del personal' });
    for (const label of [
      'Clientes',
      'Horario',
      'Actividades',
      'Equipo',
      'Caja',
      'Analítica',
      'Ajustes',
    ]) {
      expect(within(navigation).getByRole('link', { name: label })).toBeInTheDocument();
    }
    expect(within(navigation).queryByRole('link', { name: 'Recepción' })).toBeNull();
    expect(within(navigation).queryByRole('link', { name: 'Mis sesiones' })).toBeNull();
  });

  it('lists only coach destinations and lands on the schedule filtered to the coach', async () => {
    const { fetchMock } = stubStaffData();
    renderStaff('/staff', 'coach');

    expect(await screen.findByRole('heading', { name: 'Horario' })).toBeInTheDocument();

    const navigation = await screen.findByRole('navigation', { name: 'Destinos del personal' });
    expect(within(navigation).getByRole('link', { name: 'Horario' })).toBeInTheDocument();
    expect(within(navigation).getByRole('link', { name: 'Mis sesiones' })).toBeInTheDocument();
    expect(within(navigation).queryByRole('link', { name: 'Actividades' })).toBeNull();
    expect(within(navigation).queryByRole('link', { name: 'Equipo' })).toBeNull();
    expect(within(navigation).queryByRole('link', { name: 'Recepción' })).toBeNull();
    expect(within(navigation).queryByRole('link', { name: 'Clientes' })).toBeNull();

    const sessionCall = fetchMock.mock.calls.find(([input]) =>
      String(input).includes('/sessions?'),
    );
    expect(String(sessionCall?.[0])).toContain('coachId=user-coach');
  });

  it('lands reception on the clients page with only the clients destination', async () => {
    stubStaffData();
    renderStaff('/staff', 'reception');

    expect(await screen.findByRole('heading', { name: 'Clientes' })).toBeInTheDocument();

    const navigation = await screen.findByRole('navigation', { name: 'Destinos del personal' });
    expect(within(navigation).getAllByRole('link')).toHaveLength(1);
    expect(within(navigation).getByRole('link', { name: 'Clientes' })).toBeInTheDocument();
    expect(within(navigation).queryByRole('link', { name: 'Recepción' })).toBeNull();
  });

  it('redirects the legacy desk URL to the clients directory', async () => {
    stubStaffData();
    const { router } = renderStaff('/staff/desk', 'reception');

    expect(await screen.findByRole('heading', { name: 'Clientes' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/staff/passes');
    expect(screen.queryByRole('heading', { name: 'Recepción' })).toBeNull();
  });

  it('redirects a coach away from the admin catalog', async () => {
    const { router } = renderStaff('/staff/activities', 'coach');

    expect(await screen.findByRole('heading', { name: 'Horario' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/staff/schedule');
    expect(screen.queryByRole('heading', { name: 'Actividades' })).toBeNull();
  });

  it('redirects a coach away from the desk route', async () => {
    stubStaffData();
    const { router } = renderStaff('/staff/desk', 'coach');

    expect(await screen.findByRole('heading', { name: 'Horario' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/staff/schedule');
    expect(screen.queryByRole('heading', { name: 'Recepción' })).toBeNull();
  });

  it('lets a dual member-and-coach user keep both areas', async () => {
    stubStaffData();
    const dual: AuthUser = {
      ...staffUser('coach'),
      id: 'user-dual',
      email: 'dual@example.com',
      displayName: 'Dual',
      roles: ['member', 'coach'],
    };
    const { router } = renderAs('/member', dual);

    expect(await screen.findByRole('heading', { name: /Hola, Dual/ })).toBeInTheDocument();
    expect(screen.getByRole('navigation')).toBeInTheDocument();

    await router.navigate('/staff');
    expect(await screen.findByRole('heading', { name: 'Horario' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Destinos del personal' })).toBeInTheDocument();

    await router.navigate('/member');
    expect(await screen.findByRole('heading', { name: /Hola, Dual/ })).toBeInTheDocument();
  });

  it('keeps the chrome mounted and marks the active destination across routes', async () => {
    stubStaffData();
    const user = userEvent.setup();
    const { router } = renderStaff('/staff/activities', 'admin');

    expect(await screen.findByRole('heading', { name: 'Actividades' })).toBeInTheDocument();
    const header = getStaffHeader();
    const navigation = screen.getByRole('navigation', { name: 'Destinos del personal' });
    expect(within(header).getByText('Catálogo de actividades')).toBeInTheDocument();
    expect(within(navigation).getByRole('link', { name: 'Actividades' })).toHaveClass(
      'Mui-selected',
    );

    await user.click(within(navigation).getByRole('link', { name: 'Horario' }));

    expect(await screen.findByRole('heading', { name: 'Horario' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/staff/schedule');
    expect(getStaffHeader()).toBe(header);
    expect(screen.getByRole('navigation', { name: 'Destinos del personal' })).toBe(navigation);
    expect(within(header).getByText('Programación semanal')).toBeInTheDocument();
    expect(within(navigation).getByRole('link', { name: 'Horario' })).toHaveClass('Mui-selected');
    expect(within(navigation).getByRole('link', { name: 'Actividades' })).not.toHaveClass(
      'Mui-selected',
    );
  });

  it('closes the temporary drawer after a mobile selection', async () => {
    stubStaffData();
    const user = userEvent.setup();
    const { router } = renderStaff('/staff/activities', 'admin');

    expect(await screen.findByRole('heading', { name: 'Actividades' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Abrir navegación' }));

    const clientLinks = await screen.findAllByRole('link', { name: 'Clientes' });
    const mobileClientLink = clientLinks[clientLinks.length - 1];
    if (!mobileClientLink) {
      throw new Error('Mobile clients destination not found');
    }
    await user.click(mobileClientLink);

    expect(await screen.findByRole('heading', { name: 'Clientes' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/staff/passes');
  });

  it('renders the permanent desktop sidebar with the role-filtered destinations', async () => {
    stubDesktopViewport();
    stubStaffData();
    renderStaff('/staff/activities', 'admin');

    expect(await screen.findByRole('heading', { name: 'Actividades' })).toBeInTheDocument();

    const sidebar = screen.getByTestId('staff-desktop-drawer');
    const navigation = within(sidebar).getByRole('navigation', {
      name: 'Destinos del personal',
    });
    expect(within(navigation).getByRole('link', { name: 'Actividades' })).toHaveClass(
      'Mui-selected',
    );
    for (const label of ['Clientes', 'Horario', 'Equipo', 'Analítica']) {
      expect(within(navigation).getByRole('link', { name: label })).toBeInTheDocument();
    }
    expect(screen.getByTestId('staff-content')).toBeInTheDocument();
  });
});
