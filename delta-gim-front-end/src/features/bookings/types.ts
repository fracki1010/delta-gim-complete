import type { MemberSummary } from '../users/types';

/** Lifecycle of a member booking row. */
export type BookingStatus = 'booked' | 'cancelled' | 'attended' | 'no_show';

/** Who caused a cancellation; kept for member history and staff audits. */
export type BookingCancelledBy = 'member' | 'staff' | 'session_cancelled';

/** Public booking shape returned by the backend. Instants are ISO-8601 UTC. */
export interface Booking {
  id: string;
  tenantId: string;
  sessionId: string;
  userId: string;
  status: BookingStatus;
  bookedAt: string;
  cancelledAt?: string;
  cancelledBy?: BookingCancelledBy;
  attendedAt?: string;
  /** Credits this booking consumed; lets staff show the exact refund. */
  creditsUsed?: number;
  /** Resolved identity on staff roster reads; `null` on booking/attendance writes. */
  member?: MemberSummary | null;
  /** Derived flag from the member record; never carries the underlying details. */
  medicalAlert?: boolean;
  createdAt: string;
  updatedAt: string;
}
