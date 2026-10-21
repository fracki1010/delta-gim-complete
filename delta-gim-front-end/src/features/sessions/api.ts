import { apiFetch } from '../../lib/api-client';
import type { Session } from './types';

/** The backend wraps the agenda in `{ sessions }`. */
interface SessionsEnvelope {
  sessions: Session[];
}

/**
 * Read the agenda for an inclusive date-only window. The backend expands each
 * `YYYY-MM-DD` boundary to a full UTC day, so no instants are sent.
 */
export async function getAgenda(from: string, to: string): Promise<Session[]> {
  const params = new URLSearchParams({ from, to });
  const { sessions } = await apiFetch<SessionsEnvelope>(`/sessions?${params.toString()}`);
  return sessions;
}
