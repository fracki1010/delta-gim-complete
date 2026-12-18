import { ThemeProvider } from '@mui/material/styles';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../src/app/router';
import { AuthProvider } from '../src/features/auth/context';
import type { AuthUser } from '../src/features/auth/types';
import type { Activity } from '../src/features/activities/types';
import type { Booking } from '../src/features/bookings/types';
import type { Session } from '../src/features/sessions/types';
import { createQueryClient } from '../src/lib/query-client';
import { theme } from '../src/theme/theme';

const member: AuthUser = {
  id: 'user-1',
  email: 'member@example.com',
  displayName: 'Member',
  avatarUrl: null,
  roles: ['member'],
  tenantId: 'tenant-1',
  status: 'active',
};

const activity: Activity = {
  id: 'activity-cross',
  tenantId: 'tenant-1',
  name: 'CrossFit',
  description: 'Entrenamiento funcional de alta intensidad.',
  category: 'cross',
  durationMinutes: 60,
  defaultCapacity: 10,
  defaultCoachId: 'coach-1',
  color: '#FF6B00',
  icon: 'fitness_center',
  creditCost: 2,
  creditKind: 'general',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const startAt = '2026-01-07T14:00:00.000Z';

const session: Session = {
  id: 'session-1',
  tenantId: 'tenant-1',
  activityId: activity.id,
  coachId: 'coach-1',
  coach: { id: 'coach-1', name: 'Coach Ana', avatarUrl: null },
  startAt,
  endAt: '2026-01-07T15:00:00.000Z',
  timezone: 'UTC',
  capacity: 10,
  bookedCount: 6,
  availableSpots: 4,
  waitingCount: 0,
  status: 'scheduled',
  source: 'manual',
  createdAt: startAt,
  updatedAt: startAt,
};

function bookingFixture(status: Booking['status'] = 'booked'): Booking {
  const instant = '2026-01-01T10:00:00.000Z';
  return {
    id: 'booking-1',
    tenantId: 'tenant-1',
    sessionId: session.id,
    userId: 'user-1',
    status,
    bookedAt: instant,
    createdAt: instant,
    updatedAt: instant,
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function noContent(): Response {
  return new Response(null, { status: 204 });
}

function notFoundResponse(): Response {
  return new Response(
    JSON.stringify({ error: { code: 'SESSION_NOT_FOUND', message: 'Session not found' } }),
    { status: 404, headers: { 'content-type': 'application/json' } },
  );
}

interface StubState {
  bookings: Booking[];
}

interface StubOptions {
  readonly unknownSession?: boolean;
  /** Override the occurrence returned by the detail and agenda reads. */
  readonly session?: Session;
  /** Tenant cancel cutoff in minutes; null means no cutoff. Defaults to null. */
  readonly memberCancelCutoffMinutes?: number | null;
}

/**
 * Route the session detail read, the agenda, the catalog and the member lists
 * to fixtures. `/sessions/:id` must match before the agenda prefix.
 */
function stubFetch(state: StubState, options: StubOptions = {}) {
  const activeSession = options.session ?? session;
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';

    if (method === 'DELETE' && url.includes('/bookings/booking-1')) {
      state.bookings = [bookingFixture('cancelled')];
      return Promise.resolve(noContent());
    }
    if (method === 'POST' && /\/sessions\/[^/]+\/bookings$/.test(url)) {
      state.bookings = [bookingFixture('booked')];
      return Promise.resolve(json({ booking: state.bookings[0] }, 201));
    }
    if (method === 'POST' && /\/sessions\/[^/]+\/waitlist$/.test(url)) {
      return Promise.resolve(
        json(
          {
            waitlistEntry: {
              id: 'entry-1',
              tenantId: 'tenant-1',
              sessionId: activeSession.id,
              userId: 'user-1',
              status: 'waiting',
              joinedAt: '2026-01-07T12:00:00.000Z',
              createdAt: '2026-01-07T12:00:00.000Z',
              updatedAt: '2026-01-07T12:00:00.000Z',
            },
            position: 2,
          },
          201,
        ),
      );
    }
    if (url.includes('/bookings/me')) return Promise.resolve(json({ bookings: state.bookings }));
    if (url.includes('/waitlist/me')) return Promise.resolve(json({ waitlist: [] }));
    if (url.includes('/activities')) return Promise.resolve(json({ activities: [activity] }));
    if (/\/sessions\/[^/?]+$/.test(url)) {
      return Promise.resolve(
        options.unknownSession ? notFoundResponse() : json({ session: activeSession }),
      );
    }
    if (url.includes('/sessions')) return Promise.resolve(json({ sessions: [activeSession] }));
    if (url.includes('/settings')) {
      return Promise.resolve(
        json({
          settings: {
            whatsappNumber: null,
            supportHours: null,
            creditsPerClass: 1,
            creditPackages: [],
            memberCancelCutoffMinutes: options.memberCancelCutoffMinutes ?? null,
          },
        }),
      );
    }
    return Promise.resolve(json({}));
  });

  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });

  return {
    router,
    ...render(
      <ThemeProvider theme={theme} defaultMode="dark">
        <QueryClientProvider client={createQueryClient()}>
          <AuthProvider initialUser={member}>
            <RouterProvider router={router} />
          </AuthProvider>
        </QueryClientProvider>
      </ThemeProvider>,
    ),
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('SessionDetailPage', () => {
  it('opens the class detail from Mis Clases and shows activity, coach, 24-hour time and status', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-07T12:00:00.000Z'));
    stubFetch({ bookings: [bookingFixture('booked')] });
    const user = userEvent.setup();

    const { router } = renderAt('/member/mis-clases');

    // The whole card is the tap target now, not just the class name.
    await user.click(await screen.findByRole('button', { name: 'Ver detalle de CrossFit' }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/member/mis-clases/${session.id}`),
    );

    expect(await screen.findByRole('heading', { name: 'CrossFit', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Cross')).toBeInTheDocument();
    expect(screen.getByText('Reservada')).toBeInTheDocument();
    expect(screen.getByText('Coach Ana')).toBeInTheDocument();
    expect(screen.getByText('Entrenamiento funcional de alta intensidad.')).toBeInTheDocument();

    // The time range stays in 24-hour format.
    expect(screen.getByText('14:00 – 15:00')).toBeInTheDocument();
    expect(screen.queryByText(/2:00/)).toBeNull();

    expect(screen.getByText('60 min')).toBeInTheDocument();
    expect(screen.queryByText('Ubicación')).toBeNull();
    expect(screen.getByText('6 de 10 lugares')).toBeInTheDocument();
    expect(screen.getByText('4 lugares disponibles')).toBeInTheDocument();
    expect(screen.getByText('2 créditos por clase')).toBeInTheDocument();
  });

  it('opens the class detail from a booking card', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-07T12:00:00.000Z'));
    stubFetch({ bookings: [] });
    const user = userEvent.setup();

    const { router } = renderAt('/member');

    await user.click(await screen.findByRole('button', { name: 'Ver detalle de CrossFit' }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/member/mis-clases/${session.id}`),
    );
    expect(await screen.findByRole('heading', { name: 'CrossFit', level: 1 })).toBeInTheDocument();
  });

  it('books the class from the detail when seats remain', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-07T12:00:00.000Z'));
    const fetchMock = stubFetch({ bookings: [] });
    const user = userEvent.setup();

    renderAt(`/member/mis-clases/${session.id}`);

    const actions = await screen.findByRole('region', { name: 'Tu reserva' });
    await user.click(within(actions).getByRole('button', { name: 'Reservar' }));

    expect(await screen.findByText('Reserva confirmada. ¡Nos vemos allí!')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Cancelar reserva' })).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).includes(`/sessions/${session.id}/bookings`) && init?.method === 'POST',
      ),
    ).toBe(true);
  });

  it('offers the waitlist from the detail when the class is full', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-07T12:00:00.000Z'));
    const fullSession: Session = {
      ...session,
      bookedCount: 10,
      availableSpots: 0,
      waitingCount: 2,
    };
    stubFetch({ bookings: [] }, { session: fullSession });
    const user = userEvent.setup();

    renderAt(`/member/mis-clases/${session.id}`);

    const actions = await screen.findByRole('region', { name: 'Tu reserva' });
    expect(within(actions).queryByRole('button', { name: 'Reservar' })).toBeNull();
    await user.click(within(actions).getByRole('button', { name: 'Unirse a la lista de espera' }));

    expect(
      await screen.findByText('Estás en el puesto #2 de la lista de espera.'),
    ).toBeInTheDocument();
  });

  it('cancels the booking from the detail after a confirmation', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-07T12:00:00.000Z'));
    const fetchMock = stubFetch({ bookings: [bookingFixture('booked')] });
    const user = userEvent.setup();

    renderAt(`/member/mis-clases/${session.id}`);

    await user.click(await screen.findByRole('button', { name: 'Cancelar reserva' }));
    await user.click(await screen.findByRole('button', { name: 'Sí, cancelar' }));

    expect(await screen.findByText('Reserva cancelada.')).toBeInTheDocument();
    expect(await screen.findByText('Cancelada')).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).includes('/bookings/booking-1') && init?.method === 'DELETE',
      ),
    ).toBe(true);
  });

  it('warns that a late cancel frees the seat but forfeits the credit', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-07T12:00:00.000Z'));
    stubFetch({ bookings: [bookingFixture('booked')] }, { memberCancelCutoffMinutes: 180 });
    const user = userEvent.setup();

    renderAt(`/member/mis-clases/${session.id}`);

    expect(
      await screen.findByText(/el crédito no se devuelve\.$/, { selector: 'p' }),
    ).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Cancelar reserva' }));

    expect(
      await screen.findByText(/Ya pasó el plazo, así que el crédito no se devolverá\./),
    ).toBeInTheDocument();
  });

  it('tells the member the credit is refunded before the cutoff', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-07T12:00:00.000Z'));
    stubFetch({ bookings: [bookingFixture('booked')] }, { memberCancelCutoffMinutes: 60 });
    const user = userEvent.setup();

    renderAt(`/member/mis-clases/${session.id}`);

    expect(
      await screen.findByText('Si cancelas antes de 1 hora de la clase, recuperas tu crédito.'),
    ).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Cancelar reserva' }));

    expect(await screen.findByText(/Recuperarás tu crédito\./)).toBeInTheDocument();
  });

  it('shows a friendly message for an unknown session id', async () => {
    stubFetch({ bookings: [] }, { unknownSession: true });

    renderAt('/member/mis-clases/unknown');

    expect(await screen.findByText('No encontramos esta clase')).toBeInTheDocument();
    expect(screen.getByTestId('session-detail-not-found')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Volver' }).length).toBeGreaterThan(0);
  });
});
