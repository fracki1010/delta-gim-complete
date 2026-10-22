import { apiFetch } from '../../lib/api-client';
import type { GrantPassInput, Pass, PassSummary, PassesResult } from './types';

/** Both pass reads answer `{ passes, summary }`. */
interface PassesEnvelope {
  passes?: Pass[];
  summary?: PassSummary;
}

/** A successful grant is wrapped in `{ pass }`. */
interface PassEnvelope {
  pass: Pass;
}

const EMPTY_SUMMARY: PassSummary = {
  availableCredits: 0,
  activePasses: 0,
  nextExpiresAt: null,
};

/**
 * Defensive default: an empty or partial envelope must never crash the pill.
 * The backend always sends both keys, but tests and older responses may not.
 */
function normalizePasses(envelope: PassesEnvelope): PassesResult {
  return {
    passes: envelope.passes ?? [],
    summary: envelope.summary ?? EMPTY_SUMMARY,
  };
}

/** Read the member's own passes and usable balance. */
export async function listMyPasses(): Promise<PassesResult> {
  return normalizePasses(await apiFetch<PassesEnvelope>('/passes/me'));
}

/** Staff view of one member's passes; the tenant comes from the session. */
export async function listUserPasses(userId: string): Promise<PassesResult> {
  return normalizePasses(await apiFetch<PassesEnvelope>(`/passes/user/${userId}`));
}

/** Grant a new credit bundle to a member. */
export async function grantPass(input: GrantPassInput): Promise<Pass> {
  const { pass } = await apiFetch<PassEnvelope>('/passes', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return pass;
}
