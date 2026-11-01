import { ThemeProvider } from '@mui/material/styles';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
import { AuthProvider } from '../src/features/auth/context';
import type { AuthUser } from '../src/features/auth/types';
import type { Invitation, RegistrationInvite } from '../src/features/team/types';
import RegistrationShareSheet from '../src/features/team/components/RegistrationShareSheet';
import { theme } from '../src/theme/theme';

const WAIT = { timeout: 5_000 } as const;
const REGISTRATION_TOKEN = 'reg-token-123';
const REGISTRATION_EXPIRY = '2026-11-05T00:00:00.000Z';

const qrcode = vi.hoisted(() => ({
  toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,registration-qr'),
}));

vi.mock('qrcode', () => ({ toDataURL: qrcode.toDataURL }));

const admin: AuthUser = {
  id: 'user-admin',
  email: 'boss@example.com',
  displayName: 'Boss',
  avatarUrl: null,
  roles: ['admin'],
  tenantId: 'tenant-1',
  status: 'active',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** Team reads plus the registration-token mint, echoing the requested role. */
function stubTeam(invites: RegistrationInvite[] = []) {
  const invitations: Invitation[] = [];
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input), 'http://localhost').pathname;
    const method = (init?.method ?? 'GET').toUpperCase();

    if (path.endsWith('/registration-tokens') && method === 'POST') {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        role?: string;
        permanent?: boolean;
      };
      return Promise.resolve(
        json(
          {
            token: REGISTRATION_TOKEN,
            expiresAt: body.permanent ? null : REGISTRATION_EXPIRY,
            role: body.role ?? 'member',
          },
          201,
        ),
      );
    }
    if (path.endsWith('/registration-tokens') && method === 'GET') {
      return Promise.resolve(json({ invites }));
    }
    if (path.match(/\/registration-tokens\/[^/]+$/) && method === 'DELETE') {
      const id = path.split('/').at(-1);
      const index = invites.findIndex((invite) => invite.id === id);
      const current = invites.at(index);
      if (current) {
        invites[index] = { ...current, active: false, revokedAt: new Date().toISOString() };
      }
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    if (path.endsWith('/invitations') && method === 'GET') {
      return Promise.resolve(json({ invitations }));
    }
    if (path.includes('/users')) {
      return Promise.resolve(json({ users: [] }));
    }
    return Promise.resolve(json({}));
  });

  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock };
}

function queryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: 0 } },
  });
}

function renderTeam() {
  const router = createMemoryRouter(routes, { initialEntries: ['/staff/team'] });

  return render(
    <ThemeProvider theme={theme} defaultMode="dark">
      <QueryClientProvider client={queryClient()}>
        <AuthProvider initialUser={admin}>
          <RouterProvider router={router} />
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

function renderSheet() {
  return render(
    <ThemeProvider theme={theme} defaultMode="dark">
      <QueryClientProvider client={queryClient()}>
        <RegistrationShareSheet open onClose={vi.fn()} />
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

function registrationPosts(fetchMock: ReturnType<typeof vi.fn>) {
  return fetchMock.mock.calls.filter(([input, init]) => {
    const path = new URL(String(input), 'http://localhost').pathname;
    return path.endsWith('/registration-tokens') && init?.method === 'POST';
  });
}

beforeEach(() => {
  qrcode.toDataURL.mockClear();
  qrcode.toDataURL.mockResolvedValue('data:image/png;base64,registration-qr');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
});

describe('role-registration share sheet', () => {
  it('generates a role link and renders its QR', async () => {
    const { fetchMock } = stubTeam();
    const origin = window.location.origin;
    const user = userEvent.setup();

    renderSheet();

    await user.click(await screen.findByRole('combobox', { name: 'Rol' }));
    await user.click(screen.getByRole('option', { name: 'Coach' }));
    await user.click(screen.getByRole('button', { name: 'Generar enlace' }));

    const image = await screen.findByRole('img', { name: 'Código QR para registrarte' });
    expect(image).toHaveAttribute('src', 'data:image/png;base64,registration-qr');
    expect(screen.getByText('Enlace para registrarse como Coach')).toBeInTheDocument();
    expect(screen.getByText(`${origin}/login?reg=${REGISTRATION_TOKEN}`)).toBeInTheDocument();
    expect(qrcode.toDataURL).toHaveBeenCalledWith(
      `${origin}/login?reg=${REGISTRATION_TOKEN}`,
      expect.objectContaining({
        margin: 2,
        color: { dark: '#0c0e11', light: '#ffffff' },
      }),
    );

    expect(screen.getByText(/El enlace vence el/)).toBeInTheDocument();

    const posts = registrationPosts(fetchMock);
    expect(posts).toHaveLength(1);
    const [, init] = posts[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ role: 'coach', expiresInDays: 7 });
  });

  it('mints a permanent members-only link and shows it never expires', async () => {
    const { fetchMock } = stubTeam();
    const user = userEvent.setup();

    renderSheet();

    await user.click(screen.getByRole('switch', { name: 'Nunca vence (solo socios)' }));

    expect(screen.queryByRole('combobox', { name: 'Vigencia' })).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Rol' })).toHaveTextContent('Socio');

    await user.click(screen.getByRole('button', { name: 'Generar enlace' }));

    expect(
      await screen.findByRole('img', { name: 'Código QR para registrarte' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Enlace para registrarse como Socio')).toBeInTheDocument();
    expect(screen.getByText('Nunca vence. Compartilo cuando quieras.')).toBeInTheDocument();
    expect(screen.queryByText(/El enlace vence el/)).toBeNull();

    const posts = registrationPosts(fetchMock);
    expect(posts).toHaveLength(1);
    const [, init] = posts[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ role: 'member', permanent: true });
  });

  it('copies the generated registration link and confirms it', async () => {
    stubTeam();
    const writeText = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

    renderSheet();

    await user.click(screen.getByRole('button', { name: 'Generar enlace' }));
    await screen.findByRole('img', { name: 'Código QR para registrarte' });
    await user.click(screen.getByRole('button', { name: 'Copiar link' }));

    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/login?reg=${REGISTRATION_TOKEN}`,
    );
    expect(await screen.findByText('Link copiado')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Link copiado' })).toBeInTheDocument();
  });

  it('opens from the team page action and mints a link for the chosen role', async () => {
    stubTeam();
    const user = userEvent.setup();

    renderTeam();

    await screen.findByRole('heading', { name: 'Equipo y Accesos' }, WAIT);
    await user.click(screen.getByRole('button', { name: 'Compartir enlace de registro' }));

    const dialog = await screen.findByRole('dialog', { name: 'Compartir registro' }, WAIT);
    await user.click(within(dialog).getByRole('button', { name: 'Generar enlace' }));

    expect(
      await within(dialog).findByRole('img', { name: 'Código QR para registrarte' }, WAIT),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(`Enlace para registrarse como Socio`)).toBeInTheDocument();
    expect(
      within(dialog).getByText(`${window.location.origin}/login?reg=${REGISTRATION_TOKEN}`),
    ).toBeInTheDocument();
  });

  it('reports a failure to mint the link without leaving the sheet', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(json({ error: { code: 'FORBIDDEN', message: 'Missing role' } }, 403)),
      ),
    );
    const user = userEvent.setup();

    renderSheet();
    await user.click(screen.getByRole('button', { name: 'Generar enlace' }));

    expect(await screen.findByText('Missing role')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Código QR para registrarte' })).toBeNull();
  });

  it('lists active invites and revokes one', async () => {
    const invites: RegistrationInvite[] = [
      {
        id: 'invite-1',
        role: 'coach',
        createdBy: 'user-admin',
        createdAt: '2026-11-01T00:00:00.000Z',
        expiresAt: null,
        uses: 0,
        maxUses: null,
        revokedAt: null,
        active: true,
      },
    ];
    const { fetchMock } = stubTeam(invites);
    const user = userEvent.setup();

    renderSheet();

    expect(await screen.findByText('Enlaces activos')).toBeInTheDocument();
    expect(screen.getByText('Nunca vence')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Revocar' }));

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(([input, init]) => {
          const path = new URL(String(input), 'http://localhost').pathname;
          return path.endsWith('/registration-tokens/invite-1') && init?.method === 'DELETE';
        }),
      ).toBe(true);
    });
  });
});
