import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import type { Session } from '../sessions/types';
import { bookSession, cancelBooking, listMyBookings } from './api';
import type { Booking } from './types';

/** Variables for the cancel mutation; `sessionId` lets it adjust the agenda cache. */
export interface CancelBookingVariables {
  readonly bookingId: string;
  readonly sessionId: string;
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
  ]);
}

/** The member's own bookings; drives the booked state and Mis Clases. */
export function useMyBookings() {
  return useQuery({
    queryKey: queryKeys.bookings.mine(),
    queryFn: listMyBookings,
    staleTime: 30_000,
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
