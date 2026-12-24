import { ThemeProvider } from '@mui/material/styles';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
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

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

interface StubOptions {
  sessions?: { id: string; activityName: string; restorableBookings: number }[];
  restoreResponse?: unknown;
}

function stubCancelled(options: StubOptions = {}) {
  const sessions = (options.sessions ?? []).map((session) => ({
    startAt: '2026-12-24T10:00:00.000Z',
    endAt: '2026-12-24T11:00:00.000Z',
    cancelledAt: '2026-12-23T01:00:00.000Z',
    ...session,
  }));

  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname;
    const method = (init?.method ?? 'GET').toUpperCase();

    if (path.endsWith('/bookings/cancelled-sessions') && method === 'GET') {
      return Promise.resolve(json({ sessions }));
    }

    if (/\/sessions\/[^/]+\/restore$/.test(path) && method === 'POST') {
      const id = path.split('/').at(-2);
      const index = sessions.findIndex((session) => session.id === id);
      if (index >= 0) sessions.splice(index, 1);
      return Promise.resolve(
        json(options.restoreResponse ?? { sessionId: id, restored: 0, failed: [] }),
      );
    }

    return Promise.resolve(json({}));
  });

  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, sessions };
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: 0 } },
  });
  const router = createMemoryRouter(routes, { initialEntries: ['/staff/schedule/cancelled'] });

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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('cancelled classes recovery', () => {
  it('shows an empty state when nothing is cancelled', async () => {
    stubCancelled();
    renderPage();

    expect(
      await screen.findByText('No hay clases canceladas a futuro.', {}, WAIT),
    ).toBeInTheDocument();
  });

  it('restores a class after confirmation and reports who could not be put back', async () => {
    const { fetchMock, sessions } = stubCancelled({
      sessions: [{ id: 'session-1', activityName: 'Pilates', restorableBookings: 3 }],
      restoreResponse: {
        sessionId: 'session-1',
        restored: 1,
        failed: [
          { bookingId: 'b2', userId: 'u2', code: 'INSUFFICIENT_CREDITS' },
          { bookingId: 'b3', userId: 'u3', code: 'SESSION_FULL' },
        ],
      },
    });
    const user = userEvent.setup();
    renderPage();

    const list = await screen.findByLabelText('Clases canceladas próximas', {}, WAIT);
    expect(await within(list).findByText('Pilates', {}, WAIT)).toBeInTheDocument();
    expect(within(list).getByText('3 reservas canceladas')).toBeInTheDocument();

    await user.click(within(list).getByRole('button', { name: 'Restaurar' }));

    const confirm = await screen.findByRole('dialog', { name: '¿Restaurar esta clase?' });
    expect(confirm).toHaveTextContent('descontando sus créditos');
    expect(confirm).toHaveTextContent('No se envían avisos');
    await user.click(within(confirm).getByRole('button', { name: 'Restaurar' }));

    expect(
      await screen.findByText(
        'Clase reabierta con 1 socio anotados. Quedaron 2 sin anotar: 1 sin crédito disponible, 1 sin cupo.',
        {},
        WAIT,
      ),
    ).toBeInTheDocument();
    expect(sessions).toHaveLength(0);

    const restoreCall = fetchMock.mock.calls.find(
      ([input, init]) =>
        String(input).endsWith('/sessions/session-1/restore') && init?.method === 'POST',
    );
    expect(restoreCall).toBeDefined();
  });
});
