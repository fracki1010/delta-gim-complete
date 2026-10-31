import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Activity } from '../src/features/activities/types';
import type { AuthUser } from '../src/features/auth/types';
import type { Booking } from '../src/features/bookings/types';
import { MisClasesPage } from '../src/features/my-classes/pages/MisClasesPage';
import type { Session } from '../src/features/sessions/types';
import type { WaitlistEntry } from '../src/features/waitlist/types';
import { renderWithProviders } from './utils/renderWithProviders';

const member: AuthUser = {
  id: 'user-1',
  email: 'member@example.com',
  displayName: 'Member',
  avatarUrl: null,
  roles: ['member'],
  tenantId: 'tenant-1',
  status: 'active',
};

const activities: Activity[] = [
  {
    id: 'activity-cross',
    tenantId: 'tenant-1',
    name: 'CrossFit',
    category: 'cross',
    durationMinutes: 60,
    defaultCapacity: 10,
    defaultCoachId: null,
    creditCost: null,
    creditKind: 'general',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'activity-cycle',
    tenantId: 'tenant-1',
    name: 'Cycling',
    category: 'cycle',
    durationMinutes: 45,
    defaultCapacity: 8,
    defaultCoachId: null,
    creditCost: null,
    creditKind: 'general',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

function sessionFixture(
  id: string,
  activityId: string,
  hour: number,
  overrides: Partial<Session> = {},
): Session {
  const startAt = `2030-01-07T${String(hour).padStart(2, '0')}:00:00.000Z`;
  return {
    id,
    tenantId: 'tenant-1',
    activityId,
    coachId: null,
    coach: null,
    startAt,
    endAt: `2030-01-07T${String(hour + 1).padStart(2, '0')}:00:00.000Z`,
    timezone: 'UTC',
    capacity: 10,
    bookedCount: 6,
    availableSpots: 4,
    waitingCount: 0,
    status: 'scheduled',
    source: 'manual',
    createdAt: startAt,
    updatedAt: startAt,
    ...overrides,
  };
}

function bookingFixture(id: string, sessionId: string): Booking {
  const instant = '2030-01-01T10:00:00.000Z';
  return {
    id,
    tenantId: 'tenant-1',
    sessionId,
    userId: 'user-1',
    status: 'booked',
    bookedAt: instant,
    createdAt: instant,
    updatedAt: instant,
  };
}

function waitlistFixture(id: string, sessionId: string): WaitlistEntry {
  const instant = '2030-01-01T10:00:00.000Z';
  return {
    id,
    tenantId: 'tenant-1',
    sessionId,
    userId: 'user-1',
    status: 'waiting',
    joinedAt: instant,
    createdAt: instant,
    updatedAt: instant,
  };
}

const sessions: Session[] = [
  sessionFixture('session-1', 'activity-cross', 15, {
    coach: { id: 'coach-1', name: 'Coach Ana', avatarUrl: null },
  }),
  sessionFixture('session-2', 'activity-cycle', 17),
];

interface StubState {
  bookings: Booking[];
  waitlist: WaitlistEntry[];
  onCancel?: (url: string) => Promise<Response>;
  onLeave?: (url: string) => Promise<Response>;
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function noContent(): Response {
  return new Response(null, { status: 204 });
}

function stubMyClasses(state: StubState) {
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';

    if (url.includes('/bookings/me')) return Promise.resolve(json({ bookings: state.bookings }));
    if (url.includes('/waitlist/me')) return Promise.resolve(json({ waitlist: state.waitlist }));
    if (url.includes('/activities')) return Promise.resolve(json({ activities }));
    if (url.includes('/sessions')) return Promise.resolve(json({ sessions }));
    if (method === 'DELETE' && url.includes('/bookings/')) {
      return state.onCancel?.(url) ?? Promise.resolve(noContent());
    }
    if (method === 'DELETE' && url.includes('/waitlist/')) {
      return state.onLeave?.(url) ?? Promise.resolve(noContent());
    }
    return Promise.resolve(json({}));
  });

  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderPage(queryClient?: QueryClient) {
  return renderWithProviders(
    <MemoryRouter initialEntries={['/member/mis-clases']}>
      <MisClasesPage />
    </MemoryRouter>,
    { initialUser: member, queryClient },
  );
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('MisClasesPage', () => {
  it('lists bookings and waitlist entries with their actions', async () => {
    stubMyClasses({
      bookings: [bookingFixture('booking-1', 'session-1')],
      waitlist: [waitlistFixture('entry-1', 'session-2')],
    });

    renderPage();

    expect(await screen.findByText('CrossFit')).toBeInTheDocument();
    expect(screen.getByText('Cycling')).toBeInTheDocument();
    expect(screen.getByText('Coach Ana')).toBeInTheDocument();
    expect(screen.getByText('Reservada')).toBeInTheDocument();
    expect(screen.getByText('En espera')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancelar reserva' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salir de la lista de espera' })).toBeInTheDocument();
    expect(screen.queryByTestId('my-classes-empty')).toBeNull();
  });

  it('renders an empty state that links back to the agenda', async () => {
    stubMyClasses({ bookings: [], waitlist: [] });

    renderPage();

    expect(await screen.findByText('Aún no tienes clases')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reservar una clase' })).toBeInTheDocument();
  });

  it('cancels a booking and updates the list plus agenda cache', async () => {
    const user = userEvent.setup();
    const state: StubState = {
      bookings: [bookingFixture('booking-1', 'session-1')],
      waitlist: [],
      onCancel: () => {
        state.bookings = [];
        return Promise.resolve(noContent());
      },
    };
    const fetchMock = stubMyClasses(state);

    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Cancelar reserva' }));

    // The member must confirm before the booking is actually cancelled.
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).includes('/bookings/booking-1') && init?.method === 'DELETE',
      ),
    ).toBe(false);

    await user.click(await screen.findByRole('button', { name: 'Sí, cancelar' }));

    expect(await screen.findByText('Reserva cancelada.')).toBeInTheDocument();
    expect(await screen.findByText('Aún no tienes clases')).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).includes('/bookings/booking-1') && init?.method === 'DELETE',
      ),
    ).toBe(true);
  });

  it('leaves the waitlist and disables the action while pending', async () => {
    const user = userEvent.setup();
    const pending = deferred<Response>();
    const state: StubState = {
      bookings: [],
      waitlist: [waitlistFixture('entry-1', 'session-2')],
      onLeave: () => pending.promise,
    };
    stubMyClasses(state);

    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Salir de la lista de espera' }));

    expect(await screen.findByRole('button', { name: 'Saliendo…' })).toBeDisabled();

    state.waitlist = [];
    pending.resolve(noContent());

    expect(await screen.findByText('Saliste de la lista de espera.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('Aún no tienes clases')).toBeInTheDocument());
  });

  it('renders a retryable error when the lists fail', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/bookings/me')) return Promise.reject(new Error('offline'));
        if (url.includes('/waitlist/me')) return Promise.resolve(json({ waitlist: [] }));
        if (url.includes('/activities')) return Promise.resolve(json({ activities }));
        if (url.includes('/sessions')) return Promise.resolve(json({ sessions }));
        return Promise.resolve(json({}));
      }),
    );

    renderPage(queryClient);

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar tus clases.');
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });
});
