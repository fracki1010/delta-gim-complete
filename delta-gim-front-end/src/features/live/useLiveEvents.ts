import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { QueryKey } from '@tanstack/react-query';
import { useAuth } from '../auth/hooks';
import { getAccessToken } from '../auth/token-store';
import { connectLiveEvents, isLiveTopic } from '../../lib/live-events';
import type { LiveTopic } from '../../lib/live-events';
import { queryKeys } from '../../lib/query-keys';

/** Query prefixes refreshed by each live topic. */
const TOPIC_QUERY_KEYS: Record<LiveTopic, readonly QueryKey[]> = {
  // The agenda and the activity schedules embed the same occurrences.
  agenda: [queryKeys.sessions.all(), queryKeys.activities.scheduleAll()],
  bookings: [queryKeys.bookings.all()],
  waitlist: [queryKeys.waitlist.all()],
  sessions: [queryKeys.sessions.all()],
  passes: [queryKeys.passes.all()],
  notifications: [queryKeys.notifications.all()],
  cash: [queryKeys.cash.all()],
};

/**
 * Subscribe to tenant live events while authenticated.
 *
 * Each frame only names the topics that changed, so the hook invalidates the
 * matching query prefixes instead of guessing payloads. The slow polling in
 * `lib/live.ts` stays in place as a safety net. Logout or unmount aborts the
 * stream, and unknown topics are ignored.
 */
export function useLiveEvents(): void {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }

    const controller = new AbortController();
    const connection = connectLiveEvents({
      getToken: getAccessToken,
      onTopics: (topics) => {
        for (const topic of topics) {
          if (!isLiveTopic(topic)) {
            continue;
          }
          for (const queryKey of TOPIC_QUERY_KEYS[topic]) {
            void queryClient.invalidateQueries({ queryKey });
          }
        }
      },
      signal: controller.signal,
    });

    return () => {
      connection.disconnect();
      controller.abort();
    };
  }, [isAuthenticated, queryClient]);
}
