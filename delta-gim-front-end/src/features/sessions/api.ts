import { apiFetch } from '../../lib/api-client';
import type { Session } from './types';

/** The backend wraps the agenda in `{ sessions }`. */
interface SessionsEnvelope {
  sessions: Session[];
}

export interface AgendaFilters {
  /** Staff agenda filter; the backend keeps the tenant from the session. */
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
  if (filters.coachId) {
    params.set('coachId', filters.coachId);
  }
  if (filters.includeCancelled) {
    params.set('includeCancelled', 'true');
  }

  const { sessions } = await apiFetch<SessionsEnvelope>(`/sessions?${params.toString()}`);
  return sessions;
}
