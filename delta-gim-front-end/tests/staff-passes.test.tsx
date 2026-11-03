import { ThemeProvider } from '@mui/material/styles';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
import { AuthProvider } from '../src/features/auth/context';
import type { AuthUser } from '../src/features/auth/types';
import type { PassSummary } from '../src/features/passes/types';
import type { UserSummary } from '../src/features/users/types';
import { theme } from '../src/theme/theme';
import { EMPTY_PROFILE } from './utils/userProfile';

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));

vi.mock('../src/lib/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/api-client')>();
  return { ...actual, apiFetch };
});

const zxing = vi.hoisted(() => {
  const stop = vi.fn();
  const decodeFromVideoDevice = vi.fn().mockResolvedValue({ stop });
  return { stop, decodeFromVideoDevice };
});

vi.mock('@zxing/browser', () => ({
  BrowserQRCodeReader: class {
    decodeFromVideoDevice = zxing.decodeFromVideoDevice;
  },
}));

// The scanner dialog is a lazy chunk; under parallel jsdom workers its first
// import can exceed the default 5s without any real regression.
const WAIT = { timeout: 15_000 } as const;
const QR_TOKEN = 'a'.repeat(48);

const reception: AuthUser = {
  id: 'user-reception',
  email: 'reception@example.com',
  displayName: 'Reception',
  avatarUrl: null,
  roles: ['reception'],
  tenantId: 'tenant-1',
  status: 'active',
};

const EMPTY_SUMMARY: PassSummary = {
  availableCredits: 0,
  generalCredits: 0,
  personalCredits: 0,
  activePasses: 0,
  nextExpiresAt: null,
};

function makeMember(index: number): UserSummary {
  const suffix = String(index).padStart(2, '0');
  return {
    ...EMPTY_PROFILE,
    id: `member-${suffix}`,
    name: `Socio ${suffix}`,
    email: `socio${suffix}@example.com`,
    avatarUrl: index === 1 ? 'https://example.com/socio-01.png' : null,
    roles: ['member'],
    status: 'active',
    memberNumber: index,
  };
}

const SOCIOS = Array.from({ length: 24 }, (_, index) => makeMember(index + 1));

interface StubOptions {
  readonly members?: readonly UserSummary[];
}

/** Directory stub: honors `search`, `limit` and the single-member read. */
function stubApi({ members = SOCIOS }: StubOptions = {}) {
  apiFetch.mockImplementation((path: string) => {
    const url = new URL(path, 'http://localhost');

    if (url.pathname === '/users') {
      const search = url.searchParams.get('search')?.toLowerCase() ?? '';
      const limit = Number(url.searchParams.get('limit') ?? '20');
      const page = Number(url.searchParams.get('page') ?? '1');
      const matches = members.filter(
        (user) =>
          user.name.toLowerCase().includes(search) || user.email.toLowerCase().includes(search),
      );
      const start = (page - 1) * limit;

      return Promise.resolve({
        users: matches.slice(start, start + limit),
        page,
        limit,
        total: matches.length,
      });
    }

    const detailMatch = url.pathname.match(/^\/users\/([^/]+)$/);
    if (detailMatch) {
      const user = members.find((candidate) => candidate.id === detailMatch[1]);
      return Promise.resolve({ user });
    }

    if (url.pathname.startsWith('/users/by-qr/')) {
      const token = decodeURIComponent(url.pathname.split('/').at(-1) ?? '');
      const user = token === QR_TOKEN ? members[0] : undefined;
      return Promise.resolve({ user });
    }

    if (url.pathname === '/settings') {
      return Promise.resolve({
        settings: {
          whatsappNumber: null,
          supportHours: null,
          creditsPerClass: 1,
          creditPackages: [],
        },
      });
    }

    if (url.pathname.startsWith('/passes/user/')) {
      if (url.pathname.endsWith('/history')) {
        return Promise.resolve({ movements: [] });
      }
      return Promise.resolve({ passes: [], summary: EMPTY_SUMMARY });
    }

    return Promise.resolve({});
  });
}

function renderPasses() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: 0 } },
  });
  const router = createMemoryRouter(routes, { initialEntries: ['/staff/passes'] });

  return {
    router,
    ...render(
      <ThemeProvider theme={theme} defaultMode="dark">
        <QueryClientProvider client={queryClient}>
          <AuthProvider initialUser={reception}>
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

beforeEach(() => {
  apiFetch.mockReset();
});

describe('staff passes console', () => {
  it('opens on the first client page without a search', async () => {
    stubApi();
    renderPasses();

    expect(await screen.findByRole('heading', { name: 'Clientes' }, WAIT)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Clientes' })).toBeInTheDocument();
    expect(await screen.findByText('Socio 01', {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText('Socio 20')).toBeInTheDocument();
    expect(screen.queryByText('Socio 21')).toBeNull();
    expect(screen.getByText('Directorio de clientes')).toBeInTheDocument();
    expect(screen.getByText('Mostrando 1–20 de 24 clientes')).toBeInTheDocument();

    const directoryCall = apiFetch.mock.calls.find(([path]) => String(path).startsWith('/users?'));
    expect(String(directoryCall?.[0])).toBe('/users?roles=member&limit=20&page=1');
  });

  it('pages through the directory with the footer controls', async () => {
    stubApi();
    const user = userEvent.setup();
    renderPasses();

    await screen.findByText('Socio 01', {}, WAIT);
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Siguiente' }));

    expect(await screen.findByText('Socio 21', {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText('Socio 24')).toBeInTheDocument();
    expect(screen.queryByText('Socio 01')).toBeNull();
    expect(screen.getByText('Mostrando 21–24 de 24 clientes')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeDisabled();
    expect(apiFetch.mock.calls.some(([path]) => String(path).includes('page=2'))).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Anterior' }));

    expect(await screen.findByText('Socio 01', {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText('Mostrando 1–20 de 24 clientes')).toBeInTheDocument();
  });

  it('changes the page size and returns to the first page', async () => {
    stubApi();
    const user = userEvent.setup();
    renderPasses();

    await screen.findByText('Socio 01', {}, WAIT);
    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    await screen.findByText('Socio 21', {}, WAIT);

    await user.selectOptions(screen.getByRole('combobox', { name: 'Por página' }), '10');

    expect(await screen.findByText('Mostrando 1–10 de 24 clientes', {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText('Socio 10')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Socio 11')).toBeNull());

    const sizedCall = apiFetch.mock.calls.find(([path]) => String(path).includes('limit=10'));
    expect(String(sizedCall?.[0])).toContain('page=1');
  });

  it('resets to the first page when the search term changes', async () => {
    stubApi();
    const user = userEvent.setup();
    renderPasses();

    await screen.findByText('Socio 01', {}, WAIT);
    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    await screen.findByText('Socio 21', {}, WAIT);

    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await user.type(await screen.findByLabelText('Buscar un cliente'), 'Socio 24');

    expect(await screen.findByText('Socio 24', {}, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Socio 21')).toBeNull());
    expect(screen.getByText('Mostrando 1–1 de 1 clientes')).toBeInTheDocument();

    const searchCall = apiFetch.mock.calls.find(([path]) =>
      String(path).includes('search=Socio+24'),
    );
    const url = new URL(String(searchCall?.[0]), 'http://localhost');
    expect(url.searchParams.get('page')).toBe('1');
  });

  it('expands the Buscar button into a server-side search', async () => {
    const members = [makeMember(1), makeMember(2)] as UserSummary[];
    stubApi({ members });
    const user = userEvent.setup();
    renderPasses();

    await screen.findByText('Socio 01', {}, WAIT);

    const searchButton = screen.getByRole('button', { name: 'Buscar' });
    await user.click(searchButton);

    const field = await screen.findByLabelText('Buscar un cliente');
    await user.type(field, 'Socio 02');

    expect(await screen.findByText('Socio 02', {}, WAIT)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Socio 01')).toBeNull());
    expect(screen.getByText('Resultados de la búsqueda')).toBeInTheDocument();

    const searchCall = apiFetch.mock.calls.find(([path]) =>
      String(path).includes('search=Socio+02'),
    );
    expect(String(searchCall?.[0])).toContain('limit=20');
    expect(String(searchCall?.[0])).toContain('page=1');
  });

  it('collapses the search and restores the first ten members', async () => {
    stubApi();
    const user = userEvent.setup();
    renderPasses();

    await screen.findByText('Socio 01', {}, WAIT);
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await user.type(await screen.findByLabelText('Buscar un cliente'), 'Socio 24');

    expect(await screen.findByText('Socio 24', {}, WAIT)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cerrar búsqueda' }));

    expect(await screen.findByText('Socio 01', {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText('Directorio de clientes')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Buscar' })).toBeInTheDocument();
  });

  it('navigates to the member detail screen when a row is clicked', async () => {
    stubApi();
    const user = userEvent.setup();
    const { router } = renderPasses();

    await screen.findByText('Socio 01', {}, WAIT);
    await user.click(screen.getByRole('button', { name: 'Abrir ficha de Socio 01' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/staff/passes/member-01'));
    expect(
      await screen.findByRole('heading', { name: 'Socio 01' }, { timeout: 10_000 }),
    ).toBeInTheDocument();
  });

  it('opens the scanned member detail from the Escanear QR action', async () => {
    stubApi();
    const user = userEvent.setup();
    const { router } = renderPasses();

    await screen.findByText('Socio 01', {}, WAIT);
    await user.click(screen.getByRole('button', { name: 'Escanear QR' }));

    const dialog = await screen.findByRole('dialog', { name: 'Escanear QR' }, WAIT);
    await user.type(within(dialog).getByLabelText('Código del socio'), QR_TOKEN);
    await user.click(within(dialog).getByRole('button', { name: 'Buscar' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/staff/passes/member-01'));
    // The detail keeps refetching; assert the stable navigation + lookup call
    // instead of a heading node that can unmount between renders.
    expect(apiFetch.mock.calls.some(([path]) => String(path).startsWith('/users/by-qr/'))).toBe(
      true,
    );
  });

  it('shows the avatar photo and status chips on a directory row', async () => {
    stubApi({ members: [makeMember(1)] });
    renderPasses();

    const avatar = await screen.findByTestId('member-avatar', {}, WAIT);
    expect(avatar).toHaveAttribute('data-avatar-src', 'https://example.com/socio-01.png');
    expect(screen.getByText('Sin apto')).toBeInTheDocument();
    expect(screen.queryByText('Sin cuota')).toBeNull();
  });
});
