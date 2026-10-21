/** A session is either a live occurrence or a cancelled one that still holds its slot. */
export type SessionStatus = 'scheduled' | 'cancelled';

/** `manual` sessions are created one by one; `generated` ones come from a recurrence rule. */
export type SessionSource = 'manual' | 'generated';

/** Public session shape returned by the backend agenda. Instants are ISO-8601 UTC. */
export interface Session {
  id: string;
  tenantId: string;
  activityId: string;
  coachId: string | null;
  startAt: string;
  endAt: string;
  timezone: string;
  capacity: number;
  bookedCount: number;
  availableSpots: number;
  location?: string;
  zone?: string;
  status: SessionStatus;
  cancelledAt?: string;
  cancellationReason?: string;
  source: SessionSource;
  generationKey?: string;
  createdAt: string;
  updatedAt: string;
}
