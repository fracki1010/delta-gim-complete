import { EventEmitter } from 'node:events';

/**
 * Small, stable vocabulary the clients subscribe to.
 *
 * A topic is a screen-level invalidation hint, not a payload: clients refetch
 * the affected resource when they see it. Keeping the set closed prevents typos
 * from silently creating channels nobody listens to.
 */
export const LIVE_TOPICS = [
  'agenda',
  'bookings',
  'waitlist',
  'sessions',
  'passes',
  'notifications',
  'cash',
] as const;

export type LiveTopic = (typeof LIVE_TOPICS)[number];

export interface EventBus {
  /** Notify every subscriber of `tenantId` that the given topics changed. */
  publish(tenantId: string, topics: readonly LiveTopic[]): void;
  /** Register a tenant-scoped listener; returns an idempotent unsubscribe. */
  subscribe(tenantId: string, listener: (topics: LiveTopic[]) => void): () => void;
}

/** One channel per tenant; the tenant id is never mixed into a shared stream. */
function channelFor(tenantId: string): string {
  return `tenant:${tenantId}`;
}

/**
 * In-process, tenant-scoped event bus backed by Node's `EventEmitter`.
 *
 * Mutations publish after they commit; an SSE connection subscribes with the
 * tenant derived from the verified token. A tenant can only ever observe its
 * own channel because publishing and subscribing both key on `tenantId`.
 * Messages are fire-and-forget: a slow or disconnected client must never block
 * the mutation that produced the event.
 */
export function createEventBus(): EventBus {
  const emitter = new EventEmitter();
  // Many concurrent SSE clients share one tenant channel; there is no useful
  // upper bound, so the default "leak" warning would only add noise.
  emitter.setMaxListeners(0);

  return {
    publish(tenantId, topics) {
      if (topics.length === 0) return;
      emitter.emit(channelFor(tenantId), [...topics]);
    },

    subscribe(tenantId, listener) {
      const channel = channelFor(tenantId);
      const wrapped = (topics: LiveTopic[]): void => listener(topics);
      emitter.on(channel, wrapped);

      return () => {
        emitter.off(channel, wrapped);
      };
    },
  };
}
