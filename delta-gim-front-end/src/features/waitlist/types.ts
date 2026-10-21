import type { MemberSummary } from '../users/types';

/** Lifecycle of a FIFO waitlist slot. */
export type WaitlistStatus = 'waiting' | 'promoted' | 'cancelled' | 'expired';

/** Public waitlist entry shape; `position` is only derived for waiting rows. */
export interface WaitlistEntry {
  id: string;
  tenantId: string;
  sessionId: string;
  userId: string;
  status: WaitlistStatus;
  joinedAt: string;
  promotedAt?: string;
  cancelledAt?: string;
  expiredAt?: string;
  position?: number;
  /** Resolved identity on staff roster reads; `null` on join responses. */
  member?: MemberSummary | null;
  createdAt: string;
  updatedAt: string;
}

/** Joining returns both the row and the server-derived FIFO position. */
export interface WaitlistJoinResult {
  waitlistEntry: WaitlistEntry;
  position: number;
}
