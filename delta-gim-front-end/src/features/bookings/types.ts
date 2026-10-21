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
  createdAt: string;
  updatedAt: string;
}
