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
import { addDaysToKey, buildWeekDays, startOfWeek } from '../src/features/booking/lib/dates';
import { useBookSession, useCancelBooking } from '../src/features/bookings/hooks';
import type { Booking } from '../src/features/bookings/types';
import type { Session } from '../src/features/sessions/types';
import { useJoinWaitlist, useMyWaitlist } from '../src/features/waitlist/hooks';
import type { WaitlistEntry } from '../src/features/waitlist/types';
import { ApiError } from '../src/lib/api-client';
import { createQueryClient } from '../src/lib/query-client';
import { queryKeys } from '../src/lib/query-keys';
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
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

const AGENDA_KEY = queryKeys.sessions.agenda('2026-10-19', '2026-10-25');
const currentMonday = buildWeekDays(startOfWeek())[0] as string;
const nextMonday = buildWeekDays(addDaysToKey(startOfWeek(), 7))[0] as string;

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
    expect(describeMutationError(result.current.error)).toBe('This class just filled up.');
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
    stubBooking({ sessions: [sessionFixture('started', currentMonday, 10, 5)] });

    renderWithProviders(<BookingPage />, { initialUser: member });

    expect(await screen.findByText('CrossFit')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Book' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Join waitlist' })).toBeNull();
  });

  it('offers the waitlist for a sold-out session and confirms the position', async () => {
    const user = userEvent.setup();
    stubBooking({
      sessions: [sessionFixture('sold-out', nextMonday, 15, 0)],
      onJoinWaitlist: () =>
        Promise.resolve(json({ waitlistEntry: { id: 'entry-1' }, position: 3 }, 201)),
    });

    renderWithProviders(<BookingPage />, { initialUser: member });

    await user.click(await screen.findByRole('button', { name: 'Next week' }));
    const joinButton = await screen.findByRole('button', { name: 'Join waitlist' });
    expect(screen.queryByRole('button', { name: 'Book' })).toBeNull();

    await user.click(joinButton);

    expect(await screen.findByText("You're #3 on the waitlist.")).toBeInTheDocument();
  });

  it('rolls back an optimistic booking and maps the server error', async () => {
    const user = userEvent.setup();
    const pending = deferred<Response>();
    stubBooking({
      sessions: [sessionFixture('free', nextMonday, 15, 5)],
      onBook: () => pending.promise,
    });

    renderWithProviders(<BookingPage />, { initialUser: member });

    await user.click(await screen.findByRole('button', { name: 'Next week' }));
    await user.click(await screen.findByRole('button', { name: 'Book' }));

    expect(await screen.findByRole('button', { name: 'Booking…' })).toBeDisabled();
    expect(await screen.findByText('4 spots free')).toBeInTheDocument();

    pending.resolve(apiError(409, 'SESSION_FULL', 'Session is full'));

    expect(await screen.findByText('This class just filled up.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Book' })).toBeInTheDocument());
    await waitFor(() => expect(screen.getByText('5 spots free')).toBeInTheDocument());
  });
});

describe('describeMutationError', () => {
  it.each([
    ['SESSION_FULL', 'This class just filled up.'],
    ['ALREADY_BOOKED', "You're already booked for this class."],
    ['SESSION_STARTED', 'This class has already started.'],
    ['SESSION_CANCELLED', 'This class was cancelled.'],
    ['SESSION_AVAILABLE', 'A spot opened up — book instead.'],
    ['ALREADY_WAITLISTED', "You're already on the waitlist."],
  ])('maps %s to member-facing copy', (code, message) => {
    expect(describeMutationError(new ApiError(409, code, 'server message'))).toBe(message);
  });

  it('falls back to a generic message for unknown failures', () => {
    expect(describeMutationError(new Error('offline'))).toBe(
      'Something went wrong. Please try again.',
    );
  });
});
