import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import { FAST_INTERVAL_MS, LIVE_INTERVAL_MS } from '../../lib/live';
import type { Session } from '../sessions/types';
import {
  bookOnBehalf,
  bookSession,
  cancelBooking,
  getSessionRoster,
  listMyBookings,
  markAttendance,
  removeFromSession,
} from './api';
import type { AttendanceInput } from './api';
import type { Booking } from './types';

/** Variables for the cancel mutation; `sessionId` lets it adjust the agenda cache. */
export interface CancelBookingVariables {
  readonly bookingId: string;
  readonly sessionId: string;
}

/** Variables for staff on-behalf booking: the session and the target member. */
export interface BookOnBehalfVariables {
  readonly sessionId: string;
  readonly userId: string;
}

type Snapshot<T> = ReadonlyArray<readonly [QueryKey, T | undefined]>;

interface MutationSnapshot {
  readonly agenda: Snapshot<Session[]>;
  readonly mine: Snapshot<Booking[]>;
}

/** Apply the same availability delta to every cached agenda week. */
function adjustAgenda(
  sessions: Session[] | undefined,
  sessionId: string,
  delta: number,
): Session[] | undefined {
  if (!sessions) {
    return undefined;
  }

  return sessions.map((session) =>
    session.id === sessionId
      ? {
          ...session,
          availableSpots: Math.max(0, session.availableSpots + delta),
          bookedCount: Math.max(0, session.bookedCount - delta),
        }
      : session,
  );
}

function optimisticBooking(sessionId: string): Booking {
  const now = new Date().toISOString();
  return {
    id: `optimistic-${sessionId}`,
    tenantId: '',
    sessionId,
    userId: '',
    status: 'booked',
    bookedAt: now,
    createdAt: now,
    updatedAt: now,
  };
}

function snapshotCaches(queryClient: QueryClient): MutationSnapshot {
  return {
    agenda: queryClient.getQueriesData<Session[]>({ queryKey: queryKeys.sessions.agendaAll() }),
    mine: queryClient.getQueriesData<Booking[]>({ queryKey: queryKeys.bookings.mineAll() }),
  };
}

function restoreCaches(queryClient: QueryClient, snapshot: MutationSnapshot | undefined): void {
  for (const [key, data] of snapshot?.agenda ?? []) {
    queryClient.setQueryData(key, data);
  }
  for (const [key, data] of snapshot?.mine ?? []) {
    queryClient.setQueryData(key, data);
  }
}

async function cancelInFlight(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.cancelQueries({ queryKey: queryKeys.sessions.agendaAll() }),
    queryClient.cancelQueries({ queryKey: queryKeys.bookings.mineAll() }),
  ]);
}

async function invalidateBookings(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.sessions.agendaAll() }),
    queryClient.invalidateQueries({ queryKey: queryKeys.bookings.mineAll() }),
    // The activity detail shows the same pool-aware seat counts.
    queryClient.invalidateQueries({ queryKey: queryKeys.activities.scheduleAll() }),
  ]);
}

/** The member's own bookings; drives the booked state and Mis Clases. */
export function useMyBookings() {
  return useQuery({
    queryKey: queryKeys.bookings.mine(),
    queryFn: listMyBookings,
    staleTime: 30_000,
    refetchInterval: FAST_INTERVAL_MS,
  });
}

/**
 * One-tap booking. The agenda and member bookings update optimistically, then
 * both caches invalidate so the server stays authoritative.
 */
export function useBookSession() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: bookSession,
    onMutate: async (sessionId) => {
      await cancelInFlight(queryClient);
      const snapshot = snapshotCaches(queryClient);

      queryClient.setQueriesData<Session[]>(
        { queryKey: queryKeys.sessions.agendaAll() },
        (sessions) => adjustAgenda(sessions, sessionId, -1),
      );
      queryClient.setQueriesData<Booking[]>(
        { queryKey: queryKeys.bookings.mineAll() },
        (bookings) => [optimisticBooking(sessionId), ...(bookings ?? [])],
      );

      return snapshot;
    },
    onError: (_error, _sessionId, snapshot) => restoreCaches(queryClient, snapshot),
    onSettled: () => invalidateBookings(queryClient),
  });
}

/**
 * Reception books a member into a session on their behalf. The write response
 * omits the resolved member identity, so the roster and agenda are refetched
 * instead of merged optimistically.
 */
export function useBookOnBehalf() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ sessionId, userId }: BookOnBehalfVariables) => bookOnBehalf(sessionId, userId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.sessions.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.bookings.rosterAll() });
    },
  });
}

/** Staff roster for one session; shorter stale window because attendance moves. */
export function useSessionRoster(sessionId: string) {
  return useQuery({
    queryKey: queryKeys.bookings.roster(sessionId),
    queryFn: () => getSessionRoster(sessionId),
    staleTime: 15_000,
    refetchInterval: LIVE_INTERVAL_MS,
  });
}

/**
 * Attendance flips optimistically so the roster updates without a reload. A
 * failed call restores the snapshot and leaves the booking in its prior state.
 */
export function useMarkAttendance() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: markAttendance,
    onMutate: async ({ sessionId, bookingId, status }: AttendanceInput) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.bookings.rosterAll() });
      const snapshot = queryClient.getQueriesData<Booking[]>({
        queryKey: queryKeys.bookings.rosterAll(),
      });
      const attendedAt = new Date().toISOString();

      queryClient.setQueryData<Booking[]>(queryKeys.bookings.roster(sessionId), (bookings) =>
        bookings?.map((booking) =>
          booking.id === bookingId ? { ...booking, status, attendedAt } : booking,
        ),
      );

      return snapshot;
    },
    onError: (_error, _variables, snapshot) => {
      for (const [key, data] of snapshot ?? []) {
        queryClient.setQueryData(key, data);
      }
    },
    onSettled: () => {
      // The write response omits `member`, so refetch instead of merging it.
      void queryClient.invalidateQueries({ queryKey: queryKeys.bookings.rosterAll() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.sessions.agendaAll() });
    },
  });
}

/** Variables for the staff removal action. */
export interface RemoveFromSessionVariables {
  readonly sessionId: string;
  readonly bookingId: string;
}

/**
 * Staff removal is not optimistic: the roster row disappears only after the
 * server confirms the refund, then every derived read is refetched.
 */
export function useRemoveFromSession() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ sessionId, bookingId }: RemoveFromSessionVariables) =>
      removeFromSession(sessionId, bookingId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.bookings.rosterAll() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.sessions.agendaAll() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.activities.scheduleAll() });
    },
  });
}

/** Cancel an existing booking with the same optimistic contract as booking. */
export function useCancelBooking() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ bookingId }: CancelBookingVariables) => cancelBooking(bookingId),
    onMutate: async ({ bookingId, sessionId }) => {
      await cancelInFlight(queryClient);
      const snapshot = snapshotCaches(queryClient);

      queryClient.setQueriesData<Session[]>(
        { queryKey: queryKeys.sessions.agendaAll() },
        (sessions) => adjustAgenda(sessions, sessionId, 1),
      );
      queryClient.setQueriesData<Booking[]>(
        { queryKey: queryKeys.bookings.mineAll() },
        (bookings) => bookings?.filter((booking) => booking.id !== bookingId),
      );

      return snapshot;
    },
    onError: (_error, _variables, snapshot) => restoreCaches(queryClient, snapshot),
    onSettled: () => invalidateBookings(queryClient),
  });
}
