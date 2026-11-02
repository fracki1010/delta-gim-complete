import type { ActivityCategory } from '../activities/types';

/** A session is either a live occurrence or a cancelled one that still holds its slot. */
export type SessionStatus = 'scheduled' | 'cancelled';

/** `manual` sessions are created one by one; `generated` ones come from a recurrence rule. */
export type SessionSource = 'manual' | 'generated';

/** Display identity the agenda attaches to a scheduled session. */
export interface SessionCoach {
  id: string;
  name: string;
  avatarUrl: string | null;
}

/** Display identity of the activity a session belongs to. */
export interface SessionActivitySummary {
  id: string;
  name: string;
  category: ActivityCategory;
  color?: string;
  icon?: string;
}

/** Public session shape returned by the backend agenda. Instants are ISO-8601 UTC. */
export interface Session {
  id: string;
  tenantId: string;
  activityId: string;
  /** Resolved activity identity; present even when the template is inactive. */
  activity?: SessionActivitySummary | null;
  coachId: string | null;
  /** Resolved coach identity, or `null` when the session has no coach. */
  coach: SessionCoach | null;
  startAt: string;
  endAt: string;
  timezone: string;
  capacity: number;
  bookedCount: number;
  availableSpots: number;
  /** Number of members currently waiting for a seat. */
  waitingCount: number;
  status: SessionStatus;
  cancelledAt?: string;
  cancellationReason?: string;
  source: SessionSource;
  generationKey?: string;
  createdAt: string;
  updatedAt: string;
}

/** Body accepted by `POST /sessions` for a one-off occurrence. */
export interface SessionInput {
  activityId: string;
  coachId?: string | null;
  startAt: string;
  timezone: string;
  durationMinutes?: number;
  capacity?: number;
}

/** Partial write accepted by `PATCH /sessions/:id`; `null` clears optional fields. */
export interface SessionUpdateInput {
  startAt?: string;
  coachId?: string | null;
  capacity?: number;
  timezone?: string;
}

/** Weekly grid materialized by `POST /sessions/generate`. */
export interface GenerationInput {
  activityId: string;
  coachId?: string | null;
  /** ISO weekdays, Monday `1` through Sunday `7`. */
  weekdays: number[];
  startTime: string;
  durationMinutes?: number;
  capacity?: number;
  timezone: string;
  from: string;
  /** `null` or omitted means the recurrence is infinite and rolls month by month. */
  to: string | null;
  exceptions?: string[];
}

/** A stored weekly recurrence rule; infinite rules carry `endsOn: null`. */
export interface SessionRule {
  id: string;
  activityId: string;
  coachId: string | null;
  /** ISO weekdays, Monday `1` through Sunday `7`. */
  weekdays: number[];
  startTime: string;
  durationMinutes: number;
  capacity: number;
  timezone: string;
  /** First calendar date included in the recurrence. */
  startsOn: string;
  /** Last calendar date, or `null` for an infinite rule. */
  endsOn: string | null;
  isActive: boolean;
}

/** Result of one idempotent generation call. */
export interface GenerationResult {
  created: number;
  skipped: number;
  sessions: Session[];
}

/** Admin bulk cancellation over an inclusive date-only range. */
export interface SuspendSessionsInput {
  readonly activityId?: string | null;
  readonly coachId?: string | null;
  readonly from: string;
  readonly to: string;
  readonly reason?: string;
}

/** Result of one idempotent bulk cancellation call. */
export interface SuspendSessionsResult {
  suspended: number;
  sessionIds: string[];
}

/** Result of deleting a recurrence rule with its future occurrences. */
export interface DeleteSessionRuleResult {
  deleted: number;
}
