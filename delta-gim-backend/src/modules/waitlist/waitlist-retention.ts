import { WaitlistEntryModel, type WaitlistStatus } from '../../models/waitlist-entry.js';

/** Terminal waitlist states that no longer participate in the FIFO queue. */
export const TERMINAL_WAITLIST_STATUSES = ['cancelled', 'expired', 'promoted'] as const;

export type TerminalWaitlistStatus = (typeof TERMINAL_WAITLIST_STATUSES)[number];

/** How long a terminal waitlist row is kept for history. */
export const WAITLIST_TERMINAL_RETENTION_DAYS = 90;

const DAY_MS = 86_400_000;

/** Cutoff for the default 90-day retention policy. */
export function waitlistRetentionCutoff(now = new Date()): Date {
  return new Date(now.getTime() - WAITLIST_TERMINAL_RETENTION_DAYS * DAY_MS);
}

/**
 * Purge terminal waitlist rows older than the retention window.
 *
 * `updatedAt` is the terminal-transition instant for every status, so it is the
 * retention clock. `waiting` rows are never touched. Returns the deleted count
 * so a scheduled operator job can report on it.
 */
export async function purgeTerminalWaitlistEntries(
  cutoff: Date = waitlistRetentionCutoff(),
  statuses: readonly TerminalWaitlistStatus[] = TERMINAL_WAITLIST_STATUSES,
): Promise<number> {
  const result = await WaitlistEntryModel.deleteMany({
    status: { $in: [...statuses] } as { $in: WaitlistStatus[] },
    updatedAt: { $lt: cutoff },
  });

  return result.deletedCount ?? 0;
}
