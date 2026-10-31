/**
 * Polling cadences for "live-ish" screens.
 *
 * These are plain TanStack Query `refetchInterval` values, not true push:
 * data refreshes on a timer while the tab is visible, plus on window focus
 * and reconnect. TanStack pauses intervals in hidden tabs by default, so
 * background tabs never keep polling.
 */

/** Staff live roster; attendance and seat counts move the fastest. */
export const LIVE_INTERVAL_MS = 15_000;

/** Agenda, member bookings, waitlist, and member detail. */
export const FAST_INTERVAL_MS = 30_000;

/** Notifications, passes, directory, cash, and analytics. */
export const SLOW_INTERVAL_MS = 60_000;
