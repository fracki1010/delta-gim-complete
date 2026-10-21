import { apiFetch } from '../../lib/api-client';
import type { WaitlistEntry, WaitlistJoinResult } from './types';

/** The backend wraps member waitlist entries in `{ waitlist }`. */
interface WaitlistEnvelope {
  waitlist: WaitlistEntry[];
}

/** Join the FIFO queue for a full session. */
export async function joinWaitlist(sessionId: string): Promise<WaitlistJoinResult> {
  return apiFetch<WaitlistJoinResult>(`/sessions/${sessionId}/waitlist`, { method: 'POST' });
}

/** Read the member's own waitlist history. */
export async function listMyWaitlist(): Promise<WaitlistEntry[]> {
  const { waitlist } = await apiFetch<WaitlistEnvelope>('/waitlist/me');
  return waitlist;
}

/** Leave the queue; the backend answers `204` with no body. */
export async function leaveWaitlist(entryId: string): Promise<void> {
  await apiFetch<void>(`/waitlist/${entryId}`, { method: 'DELETE' });
}

/** Staff view of a session queue, enriched and ordered by FIFO position. */
export async function getSessionWaitlist(sessionId: string): Promise<WaitlistEntry[]> {
  const { waitlist } = await apiFetch<WaitlistEnvelope>(`/sessions/${sessionId}/waitlist`);
  return waitlist;
}
