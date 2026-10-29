import { ThemeProvider } from '@mui/material/styles';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
import { AuthProvider } from '../src/features/auth/context';
import type { AuthUser } from '../src/features/auth/types';
import type { Invitation } from '../src/features/team/types';
import RegistrationShareSheet from '../src/features/team/components/RegistrationShareSheet';
import { theme } from '../src/theme/theme';

const WAIT = { timeout: 5_000 } as const;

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

function stubTeam() {
  const invitations: Invitation[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input), 'http://localhost').pathname;
      const method = (init?.method ?? 'GET').toUpperCase();

      if (path.endsWith('/invitations') && method === 'GET') {
        return Promise.resolve(json({ invitations }));
      }
      if (path.includes('/users')) {
        return Promise.resolve(json({ users: [] }));
      }
      return Promise.resolve(json({}));
    }),
  );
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

function renderSheet() {
  return render(
    <ThemeProvider theme={theme} defaultMode="dark">
      <RegistrationShareSheet open onClose={vi.fn()} />
    </ThemeProvider>,
  );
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

describe('self-registration share sheet', () => {
  it('renders a QR for the app URL with instructions and a copy action', async () => {
    const origin = window.location.origin;

    renderSheet();

    const image = await screen.findByRole('img', { name: 'Código QR para registrarte' });
    expect(image).toHaveAttribute('src', 'data:image/png;base64,registration-qr');
    expect(screen.getByText(origin)).toBeInTheDocument();
    expect(screen.getByText('Escaneá y entrá con Google para registrarte.')).toBeInTheDocument();
    expect(
      screen.getByText('El personal invitado conserva el rol y la sede de su invitación.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copiar link' })).toBeInTheDocument();

    expect(qrcode.toDataURL).toHaveBeenCalledWith(
      origin,
      expect.objectContaining({
        margin: 2,
        color: { dark: '#0c0e11', light: '#ffffff' },
      }),
    );
  });

  it('copies the registration link and confirms it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

    renderSheet();

    await screen.findByRole('img', { name: 'Código QR para registrarte' });
    await user.click(screen.getByRole('button', { name: 'Copiar link' }));

    expect(writeText).toHaveBeenCalledWith(window.location.origin);
    expect(await screen.findByText('Link copiado')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Link copiado' })).toBeInTheDocument();
  });

  it('opens from the team page action', async () => {
    stubTeam();
    const user = userEvent.setup();

    renderTeam();

    await screen.findByRole('heading', { name: 'Equipo y Accesos' }, WAIT);
    await user.click(screen.getByRole('button', { name: 'Compartir enlace de registro' }));

    const dialog = await screen.findByRole('dialog', { name: 'Compartir registro' }, WAIT);
    expect(within(dialog).getByText(window.location.origin)).toBeInTheDocument();
    expect(
      await within(dialog).findByRole('img', { name: 'Código QR para registrarte' }),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Copiar link' })).toBeInTheDocument();
  });
});
