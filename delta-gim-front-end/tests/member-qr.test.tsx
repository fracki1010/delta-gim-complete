import type { ReactNode } from 'react';
import { ThemeProvider } from '@mui/material/styles';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import MemberQrDialog from '../src/features/users/components/MemberQrDialog';
import MemberQrScannerDialog from '../src/features/staff/components/MemberQrScannerDialog';
import type { UserSummary } from '../src/features/users/types';
import { theme } from '../src/theme/theme';
import { EMPTY_PROFILE } from './utils/userProfile';

const TOKEN = 'a'.repeat(48);
const ROTATED_TOKEN = 'b'.repeat(48);

const zxing = vi.hoisted(() => {
  const stop = vi.fn();
  const decodeFromVideoDevice = vi.fn().mockResolvedValue({ stop });
  return { stop, decodeFromVideoDevice };
});

const qrcode = vi.hoisted(() => ({
  toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,qr-code'),
}));

vi.mock('qrcode', () => ({ toDataURL: qrcode.toDataURL }));

vi.mock('@zxing/browser', () => ({
  BrowserQRCodeReader: class {
    decodeFromVideoDevice = zxing.decodeFromVideoDevice;
  },
}));

vi.mock('../src/features/auth/hooks', () => ({
  useAuth: () => ({
    user: {
      id: 'member-1',
      email: 'ada@example.com',
      displayName: 'Ada Lovelace',
      avatarUrl: null,
      roles: ['member'],
      tenantId: 'tenant-1',
      status: 'active',
      memberNumber: 42,
    },
  }),
}));

const MEMBER: UserSummary = {
  ...EMPTY_PROFILE,
  id: 'member-1',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  roles: ['member'],
  status: 'active',
  memberNumber: 42,
  membership: {
    status: 'active',
    dueDate: '2026-11-30T00:00:00.000Z',
    paidAt: '2026-11-01T10:00:00.000Z',
  },
  medical: { status: 'valid', expiresAt: '2027-05-01T00:00:00.000Z' },
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function stubQrApi({ lookupStatus = 200 }: { readonly lookupStatus?: number } = {}) {
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname;
    const method = (init?.method ?? 'GET').toUpperCase();

    if (path.endsWith('/users/me/qr') && method === 'GET') {
      return Promise.resolve(json({ qr: { token: TOKEN } }));
    }

    if (path.endsWith('/users/me/qr/rotate') && method === 'POST') {
      return Promise.resolve(json({ qr: { token: ROTATED_TOKEN } }));
    }

    if (path.includes('/users/by-qr/')) {
      if (lookupStatus !== 200) {
        return Promise.resolve(
          json(
            { error: { code: 'USER_NOT_FOUND', message: 'Usuario no encontrado' } },
            lookupStatus,
          ),
        );
      }
      return Promise.resolve(json({ user: MEMBER }));
    }

    return Promise.resolve(json({}));
  });

  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderWithProviders(ui: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: 0 } },
  });

  return render(
    <ThemeProvider theme={theme}>
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    </ThemeProvider>,
  );
}

function calledPath(
  fetchMock: ReturnType<typeof stubQrApi>,
  path: string,
  method = 'GET',
): boolean {
  return fetchMock.mock.calls.some(([input, init]) => {
    const url = new URL(String(input), 'http://localhost');
    return url.pathname === path && ((init?.method ?? 'GET') as string).toUpperCase() === method;
  });
}

beforeEach(() => {
  zxing.stop.mockClear();
  zxing.decodeFromVideoDevice.mockClear();
  zxing.decodeFromVideoDevice.mockResolvedValue({ stop: zxing.stop });
  qrcode.toDataURL.mockClear();
  qrcode.toDataURL.mockResolvedValue('data:image/png;base64,qr-code');
});

describe('member QR dialog', () => {
  it('fetches the token and renders a scannable QR with the member name', async () => {
    const fetchMock = stubQrApi();

    renderWithProviders(<MemberQrDialog open onClose={vi.fn()} />);

    const image = await screen.findByRole('img', { name: 'Código QR de Ada Lovelace' });
    expect(image).toHaveAttribute('src', 'data:image/png;base64,qr-code');
    expect(await screen.findByText('Ada Lovelace')).toBeInTheDocument();
    expect(await screen.findByText('#42')).toBeInTheDocument();
    expect(await screen.findByText(TOKEN)).toBeInTheDocument();

    expect(calledPath(fetchMock, '/api/users/me/qr')).toBe(true);
    expect(qrcode.toDataURL).toHaveBeenCalledWith(
      TOKEN,
      expect.objectContaining({
        margin: 2,
        color: { dark: '#0c0e11', light: '#ffffff' },
      }),
    );
  });

  it('rotates the code after confirmation and re-renders the new token', async () => {
    const fetchMock = stubQrApi();
    const user = userEvent.setup();

    renderWithProviders(<MemberQrDialog open onClose={vi.fn()} />);

    await screen.findByText(TOKEN);
    await user.click(screen.getByRole('button', { name: 'Rotar código' }));

    expect(screen.getByRole('dialog', { name: '¿Rotar tu código?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sí, rotar' }));

    expect(await screen.findByText(ROTATED_TOKEN)).toBeInTheDocument();
    expect(calledPath(fetchMock, '/api/users/me/qr/rotate', 'POST')).toBe(true);
    expect(qrcode.toDataURL).toHaveBeenLastCalledWith(
      ROTATED_TOKEN,
      expect.objectContaining({ margin: 2 }),
    );
  });

  it('shows a recoverable error when the token cannot be loaded', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(json({ error: { code: 'INTERNAL', message: 'boom' } }, 500))),
    );

    renderWithProviders(<MemberQrDialog open onClose={vi.fn()} />);

    expect(
      await screen.findByText('No pudimos cargar tu código QR. Inténtalo de nuevo.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });
});

describe('reception QR scanner', () => {
  it('resolves a scanned token and shows the member card', async () => {
    const fetchMock = stubQrApi();

    renderWithProviders(<MemberQrScannerDialog open onClose={vi.fn()} />);

    await waitFor(() => expect(zxing.decodeFromVideoDevice).toHaveBeenCalled());

    const onDecode = zxing.decodeFromVideoDevice.mock.calls[0]?.[2] as (
      result: { getText: () => string } | undefined,
      error: undefined,
      controls: { stop: () => void },
    ) => void;

    await act(async () => {
      onDecode({ getText: () => TOKEN }, undefined, { stop: zxing.stop });
    });

    expect(await screen.findByText('Socio identificado.')).toBeInTheDocument();
    expect(await screen.findByText('Ada Lovelace')).toBeInTheDocument();
    expect(screen.getByText('#42')).toBeInTheDocument();
    expect(calledPath(fetchMock, `/api/users/by-qr/${TOKEN}`)).toBe(true);
    expect(zxing.stop).toHaveBeenCalled();
  });

  it('resolves a token pasted into the manual fallback', async () => {
    const fetchMock = stubQrApi();
    const user = userEvent.setup();

    renderWithProviders(<MemberQrScannerDialog open onClose={vi.fn()} />);

    await user.type(screen.getByLabelText('Código del socio'), TOKEN);
    await user.click(screen.getByRole('button', { name: 'Buscar' }));

    expect(await screen.findByText('Socio identificado.')).toBeInTheDocument();
    expect(screen.getByText('#42')).toBeInTheDocument();
    expect(calledPath(fetchMock, `/api/users/by-qr/${TOKEN}`)).toBe(true);
  });

  it('reports an unknown token without leaving the manual fallback', async () => {
    stubQrApi({ lookupStatus: 404 });
    const user = userEvent.setup();

    renderWithProviders(<MemberQrScannerDialog open onClose={vi.fn()} />);

    await user.type(screen.getByLabelText('Código del socio'), TOKEN);
    await user.click(screen.getByRole('button', { name: 'Buscar' }));

    expect(await screen.findByText('Socio no encontrado.')).toBeInTheDocument();
    expect(screen.getByLabelText('Código del socio')).toBeInTheDocument();
  });

  it('falls back to manual entry when the camera cannot start', async () => {
    stubQrApi();
    zxing.decodeFromVideoDevice.mockRejectedValueOnce(new Error('NotAllowedError'));

    renderWithProviders(<MemberQrScannerDialog open onClose={vi.fn()} />);

    expect(
      await screen.findByText(
        'No pudimos acceder a la cámara. Revisa los permisos del navegador o ingresa el código manualmente.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Código del socio')).toBeInTheDocument();
  });
});
