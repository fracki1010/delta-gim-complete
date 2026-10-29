import { ThemeProvider } from '@mui/material/styles';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toPng } from 'html-to-image';
import { routes } from '../src/app/router';
import { AuthProvider } from '../src/features/auth/context';
import type { AuthUser } from '../src/features/auth/types';
import type { Invitation } from '../src/features/team/types';
import { theme } from '../src/theme/theme';

vi.mock('html-to-image', () => ({ toPng: vi.fn() }));

const toPngMock = vi.mocked(toPng);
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

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

interface InvitationBody {
  email: string;
  name?: string;
  role: Invitation['role'];
}

/** Stateful stub for invitation reads/writes, echoing the optional name. */
function stubTeam() {
  const invitations: Invitation[] = [
    {
      id: 'inv-1',
      email: 'ana@example.com',
      name: 'Ana Coach',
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
      const body = JSON.parse(String(init?.body)) as InvitationBody;
      const created: Invitation = {
        id: `inv-${invitations.length + 1}`,
        email: body.email,
        ...(body.name ? { name: body.name } : {}),
        tenantId: 'tenant-1',
        role: body.role,
        status: 'pending',
        expiresAt: '2026-11-08T00:00:00.000Z',
      };
      invitations.push(created);
      return Promise.resolve(json({ invitation: created }, 201));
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

async function invite(
  user: ReturnType<typeof userEvent.setup>,
  email: string,
  name?: string,
): Promise<HTMLElement> {
  await screen.findByRole('heading', { name: 'Equipo y Accesos' }, WAIT);
  await user.click(screen.getByRole('button', { name: 'Invitar personal' }));

  const dialog = await screen.findByRole('dialog');
  await user.type(within(dialog).getByLabelText('Correo'), email);
  if (name) {
    await user.type(within(dialog).getByLabelText('Nombre'), name);
  }
  await user.click(within(dialog).getByRole('button', { name: 'Enviar invitación' }));

  return screen.findByRole('dialog', { name: 'Tarjeta de invitación' }, WAIT);
}

let clickSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  toPngMock.mockReset();
  toPngMock.mockResolvedValue('data:image/png;base64,AAAA');

  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    value: vi.fn(() => 'blob:invitation-card'),
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    value: vi.fn(),
  });

  clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(URL, 'createObjectURL');
  Reflect.deleteProperty(URL, 'revokeObjectURL');
  Reflect.deleteProperty(navigator, 'share');
  Reflect.deleteProperty(navigator, 'canShare');
});

describe('personalized invitation card', () => {
  it('includes and sends the optional invitee name', async () => {
    const { fetchMock } = stubTeam();
    const user = userEvent.setup();
    renderTeam();

    const cardDialog = await invite(user, 'newcoach@example.com', 'New Coach');

    expect(within(cardDialog).getByText('New Coach')).toBeInTheDocument();

    const postCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(String(postCall?.[1]?.body))).toEqual({
      email: 'newcoach@example.com',
      name: 'New Coach',
      role: 'coach',
    });
  });

  it('opens the card dialog after inviting and shows name, role and the link', async () => {
    stubTeam();
    const user = userEvent.setup();
    renderTeam();

    const cardDialog = await invite(user, 'newcoach@example.com', 'Ana Gómez');

    expect(within(cardDialog).getByText('Ana Gómez')).toBeInTheDocument();
    expect(within(cardDialog).getByText('Coach')).toBeInTheDocument();
    expect(within(cardDialog).getByText('Acceso')).toBeInTheDocument();
    expect(within(cardDialog).queryByText('newcoach@example.com')).toBeNull();
    expect(
      within(cardDialog).getByRole('button', { name: 'Compartir por WhatsApp' }),
    ).toBeVisible();
    expect(within(cardDialog).getByRole('button', { name: 'Descargar imagen' })).toBeVisible();
  });

  it('falls back to a neutral name when no name is given', async () => {
    stubTeam();
    const user = userEvent.setup();
    renderTeam();

    const cardDialog = await invite(user, 'sin-nombre@example.com');

    expect(within(cardDialog).getByText('vos')).toBeInTheDocument();
    expect(within(cardDialog).queryByText('sin-nombre')).toBeNull();
  });

  it('shares the generated PNG through the native share sheet when available', async () => {
    stubTeam();
    const user = userEvent.setup();
    const canShare = vi.fn(() => true);
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: canShare });
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });

    renderTeam();
    const cardDialog = await invite(user, 'newcoach@example.com', 'Ana Gómez');

    await user.click(within(cardDialog).getByRole('button', { name: 'Compartir por WhatsApp' }));

    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    const payload = share.mock.calls[0]?.[0] as ShareData;
    expect(payload.text).toContain('DELTA GIM');
    expect(payload.text).toContain('Iniciá sesión con Google');
    expect(payload.text).not.toContain('newcoach@example.com');
    expect(payload.files).toHaveLength(1);
    expect(payload.files?.[0]?.type).toBe('image/png');
    expect(toPngMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ cacheBust: true, pixelRatio: 2 }),
    );
    expect(clickSpy).not.toHaveBeenCalled();
  });

  it('downloads the PNG and opens wa.me when native file sharing is unavailable', async () => {
    stubTeam();
    const user = userEvent.setup();
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    renderTeam();
    const cardDialog = await invite(user, 'newcoach@example.com', 'Ana Gómez');

    await user.click(within(cardDialog).getByRole('button', { name: 'Compartir por WhatsApp' }));

    await waitFor(() => expect(clickSpy).toHaveBeenCalledTimes(1));
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(String(openSpy.mock.calls[0]?.[0])).toContain('https://wa.me/?text=');
  });

  it('downloads the PNG from the download action', async () => {
    stubTeam();
    const user = userEvent.setup();
    renderTeam();

    const cardDialog = await invite(user, 'newcoach@example.com', 'Ana Gómez');

    await user.click(within(cardDialog).getByRole('button', { name: 'Descargar imagen' }));

    await waitFor(() => expect(clickSpy).toHaveBeenCalledTimes(1));
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  });

  it('shows a Spanish error and keeps the download action when export fails', async () => {
    stubTeam();
    const user = userEvent.setup();
    toPngMock.mockRejectedValueOnce(new Error('canvas exploded'));

    renderTeam();
    const cardDialog = await invite(user, 'newcoach@example.com', 'Ana Gómez');

    await user.click(within(cardDialog).getByRole('button', { name: 'Descargar imagen' }));

    expect(
      await screen.findByText(
        'No se pudo generar la imagen de la tarjeta. Inténtalo de nuevo.',
        {},
        WAIT,
      ),
    ).toBeInTheDocument();
    expect(within(cardDialog).getByRole('button', { name: 'Descargar imagen' })).toBeEnabled();
  });

  it('reopens the card from the invitation card action', async () => {
    stubTeam();
    const user = userEvent.setup();
    renderTeam();

    await screen.findByRole('heading', { name: 'Equipo y Accesos' }, WAIT);
    await user.click(screen.getByRole('tab', { name: /Invitaciones/ }));
    const list = await screen.findByRole('list', { name: 'Invitaciones' }, WAIT);
    await user.click(within(list).getByRole('button', { name: 'Tarjeta QR' }));

    const cardDialog = await screen.findByRole('dialog', { name: 'Tarjeta de invitación' }, WAIT);
    expect(within(cardDialog).getByText('Ana Coach')).toBeInTheDocument();
    expect(within(cardDialog).queryByText('ana@example.com')).toBeNull();
    expect(within(cardDialog).getByText('Coach')).toBeInTheDocument();
  });
});
