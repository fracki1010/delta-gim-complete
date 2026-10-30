import { ThemeProvider } from '@mui/material/styles';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Suspense, lazy } from 'react';
import type { ComponentType } from 'react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
import { AuthLoading } from '../src/components/auth/AuthLoading';
import { AuthProvider } from '../src/features/auth/context';
import type { AuthUser } from '../src/features/auth/types';
import { createQueryClient } from '../src/lib/query-client';
import { theme } from '../src/theme/theme';

vi.mock('@react-oauth/google', () => ({
  GoogleLogin: () => <button type="button">continue with google</button>,
}));

// A never-resolving bootstrap keeps the session in its loading state so the
// guards cannot redirect while the deferred decision is pending.
vi.mock('../src/features/auth/api', () => ({
  bootstrapSession: () => new Promise<never>(() => {}),
  loginWithGoogle: vi.fn(),
  logoutSession: vi.fn(),
}));

const member: AuthUser = {
  id: 'user-1',
  email: 'member@example.com',
  displayName: 'Member',
  avatarUrl: null,
  roles: ['member'],
  tenantId: 'tenant-1',
  status: 'active',
};

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

/** Empty agenda and catalog so the booking route can render without network. */
function stubBookingData() {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/activities')) return Promise.resolve(json({ activities: [] }));
      if (url.includes('/bookings/me')) return Promise.resolve(json({ bookings: [] }));
      if (url.includes('/waitlist/me')) return Promise.resolve(json({ waitlist: [] }));
      if (url.includes('/sessions')) return Promise.resolve(json({ sessions: [] }));
      if (url.includes('/settings')) {
        return Promise.resolve(
          json({
            settings: {
              whatsappNumber: '+5491112345678',
              supportHours: 'Lunes a viernes de 8 a 22 h',
            },
          }),
        );
      }
      return Promise.resolve(json({}));
    }),
  );
}

function renderAt(path: string, authProps: { readonly initialUser?: AuthUser | null } = {}) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });

  return {
    router,
    ...render(
      <ThemeProvider theme={theme} defaultMode="dark">
        <QueryClientProvider client={createQueryClient()}>
          <AuthProvider {...authProps}>
            <RouterProvider router={router} />
          </AuthProvider>
        </QueryClientProvider>
      </ThemeProvider>,
    ),
  };
}

/** Member app bar: the only banner that hosts the account shortcut. */
function getMemberHeader(): HTMLElement {
  const header = screen
    .getAllByRole('banner')
    .find((candidate) => within(candidate).queryByRole('button', { name: 'Ir a mi perfil' }));

  if (!header) {
    throw new Error('Member app bar not found');
  }

  return header;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('lazy routes', () => {
  it('renders the status fallback while a lazy chunk is still loading', () => {
    const NeverResolves = lazy(() => new Promise<{ default: ComponentType }>(() => {}));

    render(
      <Suspense fallback={<AuthLoading />}>
        <NeverResolves />
      </Suspense>,
    );

    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('loads the lazy login route after the chunk resolves', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'test-client-id');

    renderAt('/login', { initialUser: null });

    expect(
      await screen.findByRole('heading', { name: 'Iniciar sesión en DELTA GIM' }),
    ).toBeInTheDocument();
  });

  it('loads the lazy health route and its async content', async () => {
    const body = { status: 'ok', database: 'connected', uptime: 42, timestamp: '2026-01-01' };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    );

    renderAt('/health', { initialUser: null });

    expect(await screen.findByRole('heading', { name: 'Estado del backend' })).toBeInTheDocument();
    expect(await screen.findByText('estado: ok')).toBeInTheDocument();
  });

  it('loads the guarded member tree with the booking agenda for a member', async () => {
    stubBookingData();

    renderAt('/member', { initialUser: member });

    expect(await screen.findByRole('heading', { name: /Hola, Member/ })).toBeInTheDocument();
    expect(screen.getByRole('navigation')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Semana siguiente' })).toBeInTheDocument();
  });

  it('loads the lazy Mis Clases route for a member', async () => {
    stubBookingData();

    renderAt('/member/mis-clases', { initialUser: member });

    expect(await screen.findByRole('heading', { name: 'Mis Clases' })).toBeInTheDocument();
    expect(await screen.findByText('Aún no tienes clases')).toBeInTheDocument();
  });

  it('keeps the member shell chrome mounted when navigating to Mis Clases', async () => {
    stubBookingData();
    const user = userEvent.setup();

    const { router } = renderAt('/member', { initialUser: member });

    expect(await screen.findByRole('heading', { name: /Hola, Member/ })).toBeInTheDocument();
    const header = getMemberHeader();
    const navigation = screen.getByRole('navigation');
    expect(screen.getByRole('button', { name: 'Reservar' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await user.click(screen.getByRole('button', { name: 'Mis Clases' }));

    expect(await screen.findByRole('heading', { name: 'Mis Clases' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/member/mis-clases');
    // Same DOM nodes: the chrome was not remounted across the route change.
    expect(getMemberHeader()).toBe(header);
    expect(screen.getByRole('navigation')).toBe(navigation);
    expect(screen.getByRole('button', { name: 'Mis Clases' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('button', { name: 'Reservar' })).not.toHaveAttribute('aria-current');
  });

  it('reflects the active member route in the header subtitle', async () => {
    stubBookingData();
    const user = userEvent.setup();

    renderAt('/member', { initialUser: member });

    const header = getMemberHeader();
    expect(within(header).getByTestId('member-section-title')).toHaveTextContent('Reservar');

    await user.click(screen.getByRole('button', { name: 'Mis Clases' }));

    expect(await screen.findByRole('heading', { name: 'Mis Clases' })).toBeInTheDocument();
    const updatedHeader = getMemberHeader();
    expect(within(updatedHeader).getByTestId('member-section-title')).toHaveTextContent(
      'Mis Clases',
    );
    expect(within(updatedHeader).getByTestId('member-section-title')).not.toHaveTextContent(
      'Reservar',
    );
  });

  it('renders the coach destination inside the member layout', async () => {
    stubBookingData();

    const { router } = renderAt('/member/coach', { initialUser: member });

    expect(await screen.findByRole('heading', { name: 'Tus coaches' })).toBeInTheDocument();
    expect(
      await screen.findByText('Todavía no tenés clases con un coach esta semana.'),
    ).toBeInTheDocument();
    expect(getMemberHeader()).toBeInTheDocument();
    expect(screen.getByRole('navigation')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/member/coach');
    expect(screen.getByRole('button', { name: 'Coach' })).toHaveAttribute('aria-current', 'page');
    expect(within(getMemberHeader()).getByTestId('member-section-title')).toHaveTextContent(
      'Coach',
    );
  });

  it('renders the help destination inside the member layout', async () => {
    stubBookingData();

    const { router } = renderAt('/member/ayuda', { initialUser: member });

    expect(await screen.findByRole('heading', { name: 'Ayuda' })).toBeInTheDocument();
    expect(screen.getByText('¿Cómo reservo una clase?')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /WhatsApp/ })).toHaveAttribute(
      'href',
      expect.stringContaining('https://wa.me/5491112345678'),
    );
    expect(getMemberHeader()).toBeInTheDocument();
    expect(screen.getByRole('navigation')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/member/ayuda');
    expect(screen.getByRole('button', { name: 'Ayuda' })).toHaveAttribute('aria-current', 'page');
    expect(within(getMemberHeader()).getByTestId('member-section-title')).toHaveTextContent(
      'Ayuda',
    );
  });

  it('does not render Mis Clases for a guest', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'test-client-id');

    renderAt('/member/mis-clases', { initialUser: null });

    expect(
      await screen.findByRole('heading', { name: 'Iniciar sesión en DELTA GIM' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Mis Clases' })).toBeNull();
  });

  it('does not render booking content for a guest', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'test-client-id');

    renderAt('/member', { initialUser: null });

    expect(
      await screen.findByRole('heading', { name: 'Iniciar sesión en DELTA GIM' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Hola, Member/ })).toBeNull();
  });

  it('does not redirect while the session is still bootstrapping', () => {
    renderAt('/member');

    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Iniciar sesión en delta-gim' })).toBeNull();
  });

  it('loads the lazy staff activity catalog for an admin', async () => {
    stubBookingData();
    const admin: AuthUser = {
      ...member,
      id: 'user-admin',
      email: 'admin@example.com',
      displayName: 'Admin',
      roles: ['admin'],
    };

    renderAt('/staff/activities', { initialUser: admin });

    expect(await screen.findByRole('heading', { name: 'Actividades' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Destinos del personal' })).toBeInTheDocument();
  });
});
