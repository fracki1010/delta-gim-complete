import { apiFetch } from '../../lib/api-client';
import type {
  DeleteSessionRuleResult,
  GenerationInput,
  GenerationResult,
  Session,
  SessionInput,
  SessionRule,
  SessionUpdateInput,
  SuspendSessionsInput,
  SuspendSessionsResult,
} from './types';

/** The backend wraps the agenda in `{ sessions }`. */
interface SessionsEnvelope {
  sessions: Session[];
}

interface SessionEnvelope {
  session: Session;
}

/** The backend wraps the active recurrence rules in `{ rules }`. */
interface SessionRulesEnvelope {
  rules: SessionRule[];
}

export interface AgendaFilters {
  /** Staff agenda filter; the backend keeps the tenant from the session. */
  readonly activityId?: string | null;
  readonly coachId?: string | null;
  readonly includeCancelled?: boolean;
}

/**
 * Read the agenda for an inclusive date-only window. The backend expands each
 * `YYYY-MM-DD` boundary to a full UTC day, so no instants are sent.
 */
export async function getAgenda(
  from: string,
  to: string,
  filters: AgendaFilters = {},
): Promise<Session[]> {
  const params = new URLSearchParams({ from, to });
  if (filters.activityId) {
    params.set('activityId', filters.activityId);
  }
  if (filters.coachId) {
    params.set('coachId', filters.coachId);
  }
  if (filters.includeCancelled) {
    params.set('includeCancelled', 'true');
  }

  const { sessions } = await apiFetch<SessionsEnvelope>(`/sessions?${params.toString()}`);
  return sessions;
}

/** Read one session, used to refresh the parent page after an edit. */
export async function getSession(id: string): Promise<Session> {
  const { session } = await apiFetch<SessionEnvelope>(`/sessions/${id}`);
  return session;
}

export async function createSession(input: SessionInput): Promise<Session> {
  const { session } = await apiFetch<SessionEnvelope>('/sessions', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return session;
}

export async function updateSession(id: string, input: SessionUpdateInput): Promise<Session> {
  const { session } = await apiFetch<SessionEnvelope>(`/sessions/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return session;
}

/** Cancel keeps the occurrence and records an optional reason. */
export async function cancelSession(id: string, reason?: string): Promise<void> {
  await apiFetch<void>(`/sessions/${id}`, {
    method: 'DELETE',
    body: JSON.stringify(reason?.trim() ? { cancellationReason: reason.trim() } : {}),
  });
}

/** Materialize a weekly rule; the response reports created and skipped slots. */
export async function generateSessions(input: GenerationInput): Promise<GenerationResult> {
  return apiFetch<GenerationResult>('/sessions/generate', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/**
 * Admin bulk cancellation over an inclusive date-only window. `from` and `to`
 * are calendar dates, so the backend expands each boundary to a whole UTC day.
 */
export async function suspendSessions(input: SuspendSessionsInput): Promise<SuspendSessionsResult> {
  return apiFetch<SuspendSessionsResult>('/sessions/suspend', {
    method: 'POST',
    body: JSON.stringify({
      ...(input.activityId ? { activityId: input.activityId } : {}),
      ...(input.coachId ? { coachId: input.coachId } : {}),
      from: input.from,
      to: input.to,
      ...(input.reason?.trim() ? { reason: input.reason.trim() } : {}),
    }),
  });
}

/** Active recurrence rules of the tenant. Admin console only. */
export async function listSessionRules(): Promise<SessionRule[]> {
  const { rules } = await apiFetch<SessionRulesEnvelope>('/sessions/rules');
  return rules;
}

/**
 * Deactivate a rule: it stops materializing future sessions while the ones
 * already generated stay in place.
 */
export async function deactivateSessionRule(id: string): Promise<void> {
  await apiFetch<void>(`/sessions/rules/${id}`, { method: 'DELETE' });
}

/**
 * Delete a recurrence: its future occurrences are cancelled with the usual
 * cascade (refunds, waitlist, notifications) and the rule stops materializing.
 */
export async function deleteSessionRule(id: string): Promise<DeleteSessionRuleResult> {
  return apiFetch<DeleteSessionRuleResult>(`/sessions/rules/${id}/delete`, { method: 'POST' });
}

export interface SessionRuleUpdateInput {
  startTime?: string;
  coachId?: string | null;
  capacity?: number;
}

/** Edits a template; the backend applies it to occurrences that start after now. */
export async function updateSessionRule(
  id: string,
  input: SessionRuleUpdateInput,
): Promise<SessionRule> {
  return apiFetch<SessionRule>(`/sessions/rules/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

/** An upcoming cancelled class, as listed for admin recovery. */
export interface CancelledSessionItem {
  id: string;
  activityName: string;
  startAt: string;
  endAt: string;
  cancelledAt: string | null;
  /** Member bookings the cancellation removed and that a restore can try to put back. */
  restorableBookings: number;
}

export interface RestoreSessionFailure {
  bookingId: string;
  userId: string;
  code: string;
}

export interface RestoreSessionResult {
  sessionId: string;
  restored: number;
  failed: RestoreSessionFailure[];
}

/** Upcoming classes currently cancelled. Admin only. */
export async function listCancelledSessions(): Promise<CancelledSessionItem[]> {
  const { sessions } = await apiFetch<{ sessions: CancelledSessionItem[] }>(
    '/bookings/cancelled-sessions',
  );
  return sessions;
}

/** Reopen a cancelled class and charge its members again where they can pay. Admin only. */
export async function restoreSession(id: string): Promise<RestoreSessionResult> {
  return apiFetch<RestoreSessionResult>(`/sessions/${id}/restore`, { method: 'POST' });
}
