import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClientProvider } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { act, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describeMutationError } from '../src/components/ui/Toast';
import type { Activity } from '../src/features/activities/types';
import type { AuthUser } from '../src/features/auth/types';
import { BookingPage } from '../src/features/booking/pages/BookingPage';
import { addDaysToKey, formatDayAriaLabel, todayDateKey } from '../src/features/booking/lib/dates';
import { useBookSession, useCancelBooking } from '../src/features/bookings/hooks';
import type { Booking } from '../src/features/bookings/types';
import type { Session } from '../src/features/sessions/types';
import { useJoinWaitlist, useMyWaitlist } from '../src/features/waitlist/hooks';
import type { WaitlistEntry } from '../src/features/waitlist/types';
import { ApiError } from '../src/lib/api-client';
import { createQueryClient } from '../src/lib/query-client';
import { queryKeys } from '../src/lib/query-keys';
import { renderWithRouter } from './utils/renderWithProviders';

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
];

const AGENDA_KEY = queryKeys.sessions.agenda('2026-10-19', '2026-10-25');

function sessionFixture(
  id: string,
  dateKey: string,
  hour: number,
  availableSpots: number,
): Session {
  const startAt = `${dateKey}T${String(hour).padStart(2, '0')}:00:00.000Z`;
  return {
    id,
    tenantId: 'tenant-1',
    activityId: 'activity-cross',
    coachId: null,
    coach: null,
    startAt,
    endAt: `${dateKey}T${String(hour + 1).padStart(2, '0')}:00:00.000Z`,
    timezone: 'UTC',
    capacity: 10,
    bookedCount: 10 - availableSpots,
    availableSpots,
    waitingCount: 0,
    status: 'scheduled',
    source: 'manual',
    createdAt: startAt,
    updatedAt: startAt,
  };
}

function bookingFixture(id: string, sessionId: string): Booking {
  const instant = '2026-10-19T10:00:00.000Z';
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

function waitlistEntryFixture(id: string, sessionId: string): WaitlistEntry {
  const instant = '2026-10-19T10:00:00.000Z';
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function apiError(status: number, code: string, message: string): Response {
  return json({ error: { code, message } }, status);
}

function createWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { readonly children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

interface StubOptions {
  readonly sessions: Session[];
  readonly onBook?: () => Promise<Response>;
  readonly onJoinWaitlist?: () => Promise<Response>;
}

/** Route the agenda reads and the two mutations to per-test responders. */
function stubBooking(options: StubOptions) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/activities')) return Promise.resolve(json({ activities }));
      if (url.includes('/bookings/me')) return Promise.resolve(json({ bookings: [] }));
      if (url.includes('/waitlist/me')) return Promise.resolve(json({ waitlist: [] }));
      if (url.includes('/bookings')) {
        return options.onBook?.() ?? Promise.resolve(json({ booking: {} }, 201));
      }
      if (url.includes('/waitlist')) {
        return options.onJoinWaitlist?.() ?? Promise.resolve(json({ position: 1 }, 201));
      }
      if (url.includes('/sessions')) return Promise.resolve(json({ sessions: options.sessions }));
      return Promise.resolve(json({}));
    }),
  );
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('booking mutations', () => {
  it('applies a booking optimistically and rolls it back on failure', async () => {
    const queryClient = createQueryClient();
    queryClient.setQueryData<Session[]>(AGENDA_KEY, [
      sessionFixture('session-1', '2026-10-19', 15, 5),
    ]);
    queryClient.setQueryData<Booking[]>(queryKeys.bookings.mine(), []);

    const pending = deferred<Response>();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => pending.promise),
    );

    const { result } = renderHook(() => useBookSession(), {
      wrapper: createWrapper(queryClient),
    });

    await act(async () => {
      result.current.mutate('session-1');
    });

    await waitFor(() =>
      expect(queryClient.getQueryData<Session[]>(AGENDA_KEY)?.[0]?.availableSpots).toBe(4),
    );
    expect(queryClient.getQueryData<Booking[]>(queryKeys.bookings.mine())?.[0]?.sessionId).toBe(
      'session-1',
    );

    await act(async () => {
      pending.resolve(apiError(409, 'SESSION_FULL', 'Session is full'));
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(queryClient.getQueryData<Session[]>(AGENDA_KEY)?.[0]?.availableSpots).toBe(5);
    expect(queryClient.getQueryData<Booking[]>(queryKeys.bookings.mine())).toHaveLength(0);
    expect(describeMutationError(result.current.error)).toBe('Esta clase acaba de llenarse.');
  });

  it('releases a seat optimistically on cancel and restores it on failure', async () => {
    const queryClient = createQueryClient();
    queryClient.setQueryData<Session[]>(AGENDA_KEY, [
      sessionFixture('session-1', '2026-10-19', 15, 4),
    ]);
    queryClient.setQueryData<Booking[]>(queryKeys.bookings.mine(), [
      bookingFixture('booking-1', 'session-1'),
    ]);

    const pending = deferred<Response>();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => pending.promise),
    );

    const { result } = renderHook(() => useCancelBooking(), {
      wrapper: createWrapper(queryClient),
    });

    await act(async () => {
      result.current.mutate({ bookingId: 'booking-1', sessionId: 'session-1' });
    });

    await waitFor(() =>
      expect(queryClient.getQueryData<Session[]>(AGENDA_KEY)?.[0]?.availableSpots).toBe(5),
    );
    expect(queryClient.getQueryData<Booking[]>(queryKeys.bookings.mine())).toHaveLength(0);

    await act(async () => {
      pending.resolve(apiError(409, 'SESSION_STARTED', 'Session has already started'));
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(queryClient.getQueryData<Session[]>(AGENDA_KEY)?.[0]?.availableSpots).toBe(4);
    expect(queryClient.getQueryData<Booking[]>(queryKeys.bookings.mine())).toHaveLength(1);
  });

  it('refetches the waitlist after joining and reports the server position', async () => {
    const queryClient = createQueryClient();
    let waitlistReads = 0;

    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/waitlist/me')) {
          waitlistReads += 1;
          return Promise.resolve(json({ waitlist: [] }));
        }
        if (url.includes('/waitlist')) {
          return Promise.resolve(
            json({ waitlistEntry: waitlistEntryFixture('entry-1', 'session-1'), position: 3 }, 201),
          );
        }
        return Promise.resolve(json({}));
      }),
    );

    const { result } = renderHook(() => ({ mine: useMyWaitlist(), join: useJoinWaitlist() }), {
      wrapper: createWrapper(queryClient),
    });

    await waitFor(() => expect(waitlistReads).toBe(1));

    let position = 0;
    await act(async () => {
      result.current.join.mutate('session-1', {
        onSuccess: (data) => {
          position = data.position;
        },
      });
    });

    await waitFor(() => expect(result.current.join.isSuccess).toBe(true));
    expect(position).toBe(3);
    await waitFor(() => expect(waitlistReads).toBeGreaterThanOrEqual(2));
  });
});

describe('BookingPage actions', () => {
  it('hides actions for a session that already started', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-07T12:00:00.000Z'));
    const today = todayDateKey();
    const user = userEvent.setup();
    stubBooking({ sessions: [sessionFixture('started', today, 0, 5)] });

    renderWithRouter(<BookingPage />, { initialUser: member });
    await user.click(screen.getByRole('button', { name: formatDayAriaLabel(today) }));

    expect(await screen.findByText('CrossFit')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reservar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Unirse a la lista de espera' })).toBeNull();
  });

  it('offers the waitlist for a sold-out session and confirms the position', async () => {
    const user = userEvent.setup();
    const nextWeekStart = addDaysToKey(todayDateKey(), 7);
    stubBooking({
      sessions: [sessionFixture('sold-out', nextWeekStart, 15, 0)],
      onJoinWaitlist: () =>
        Promise.resolve(json({ waitlistEntry: { id: 'entry-1' }, position: 3 }, 201)),
    });

    renderWithRouter(<BookingPage />, { initialUser: member });

    await user.click(await screen.findByRole('button', { name: 'Semana siguiente' }));
    const joinButton = await screen.findByRole('button', { name: 'Unirse a la lista de espera' });
    expect(screen.queryByRole('button', { name: 'Reservar' })).toBeNull();

    await user.click(joinButton);

    expect(
      await screen.findByText('Estás en el puesto #3 de la lista de espera.'),
    ).toBeInTheDocument();
  });

  it('rolls back an optimistic booking and maps the server error', async () => {
    const user = userEvent.setup();
    const pending = deferred<Response>();
    const nextWeekStart = addDaysToKey(todayDateKey(), 7);
    stubBooking({
      sessions: [sessionFixture('free', nextWeekStart, 15, 5)],
      onBook: () => pending.promise,
    });

    renderWithRouter(<BookingPage />, { initialUser: member });

    await user.click(await screen.findByRole('button', { name: 'Semana siguiente' }));
    await user.click(await screen.findByRole('button', { name: 'Reservar' }));

    expect(await screen.findByRole('button', { name: 'Reservando…' })).toBeDisabled();
    expect(await screen.findByText('4 lugares disponibles')).toBeInTheDocument();

    pending.resolve(apiError(409, 'SESSION_FULL', 'Session is full'));

    expect(await screen.findByText('Esta clase acaba de llenarse.')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Reservar' })).toBeInTheDocument(),
    );
    await waitFor(() => expect(screen.getByText('5 lugares disponibles')).toBeInTheDocument());
  });
});

describe('describeMutationError', () => {
  it.each([
    ['SESSION_FULL', 'Esta clase acaba de llenarse.'],
    ['ALREADY_BOOKED', 'Ya tienes una reserva para esta clase.'],
    ['SESSION_STARTED', 'Esta clase ya comenzó.'],
    ['SESSION_CANCELLED', 'Esta clase fue cancelada.'],
    ['SESSION_AVAILABLE', 'Se liberó un lugar: reserva en lugar de esperar.'],
    ['ALREADY_WAITLISTED', 'Ya estás en la lista de espera.'],
  ])('maps %s to member-facing copy', (code, message) => {
    expect(describeMutationError(new ApiError(409, code, 'server message'))).toBe(message);
  });

  it('falls back to a generic message for unknown failures', () => {
    expect(describeMutationError(new Error('offline'))).toBe('Algo salió mal. Inténtalo de nuevo.');
  });
});
