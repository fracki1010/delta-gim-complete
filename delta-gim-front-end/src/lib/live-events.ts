import { refreshAccessToken, resolveBaseUrl } from './api-client';

/**
 * Live invalidation topics mirrored from the backend event bus.
 *
 * A topic is a hint that a screen-level resource changed; it carries no
 * payload. Unknown topics from newer backends are ignored by consumers.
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

/** Narrow an arbitrary string to a known {@link LiveTopic}. */
export function isLiveTopic(value: string): value is LiveTopic {
  return (LIVE_TOPICS as readonly string[]).includes(value);
}

/** First reconnect delay; doubles on every failed attempt. */
const INITIAL_BACKOFF_MS = 1_000;

/** Upper bound so a long outage never waits minutes between retries. */
const MAX_BACKOFF_MS = 30_000;

export interface LiveEventsOptions {
  /** Read the current access token; called before every connection attempt. */
  readonly getToken: () => string | null;
  /** Receive the topic list from one `data:` frame. */
  readonly onTopics: (topics: readonly string[]) => void;
  /** Aborting this signal stops the stream and suppresses reconnection. */
  readonly signal: AbortSignal;
}

export interface LiveEventsConnection {
  /** Drop the connection and any pending reconnect. */
  disconnect: () => void;
}

/** Convert the accumulated `data:` lines of one frame into a topic list. */
function parseTopics(dataLines: readonly string[]): string[] | null {
  if (dataLines.length === 0) {
    return null;
  }

  try {
    const payload: unknown = JSON.parse(dataLines.join('\n'));
    if (typeof payload !== 'object' || payload === null) {
      return null;
    }

    const { topics } = payload as { topics?: unknown };
    if (!Array.isArray(topics)) {
      return null;
    }

    return topics.filter((topic): topic is string => typeof topic === 'string');
  } catch {
    // A malformed frame must never tear down the stream.
    return null;
  }
}

/**
 * Read an SSE body line by line. `data:` lines accumulate until a blank line
 * closes the frame; lines starting with `:` are comments (the backend uses them
 * as heartbeats) and are ignored.
 */
async function consumeStream(
  body: ReadableStream<Uint8Array>,
  onTopics: (topics: readonly string[]) => void,
  signal: AbortSignal,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let dataLines: string[] = [];

  const cancelReader = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal.addEventListener('abort', cancelReader, { once: true });

  const handleLine = (line: string) => {
    if (line.startsWith(':')) {
      return;
    }
    if (line.startsWith('data:')) {
      dataLines.push(line.slice('data:'.length).replace(/^ /, ''));
      return;
    }
    if (line.length === 0) {
      const topics = parseTopics(dataLines);
      dataLines = [];
      if (topics && topics.length > 0) {
        onTopics(topics);
      }
    }
  };

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf('\n');
      while (newline !== -1) {
        const raw = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        handleLine(raw.endsWith('\r') ? raw.slice(0, -1) : raw);
        newline = buffer.indexOf('\n');
      }
    }

    // A server that closes without a trailing blank line still gets its last
    // frame delivered.
    handleLine(buffer.endsWith('\r') ? buffer.slice(0, -1) : buffer);
  } finally {
    signal.removeEventListener('abort', cancelReader);
    reader.releaseLock();
  }
}

/** Abortable delay so `disconnect()` never leaves a retry timer behind. */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }

    const finish = () => {
      signal.removeEventListener('abort', finish);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener('abort', finish, { once: true });
  });
}

/**
 * Connect to the tenant's SSE endpoint with a fetch-based stream.
 *
 * `EventSource` cannot attach the bearer token, so the stream is opened with
 * `fetch` instead. On a network error or an unexpected stream end the client
 * reconnects with exponential backoff, reading a fresh token each time. The
 * returned cleanup aborts the in-flight request and cancels any retry.
 */
export function connectLiveEvents({
  getToken,
  onTopics,
  signal,
}: LiveEventsOptions): LiveEventsConnection {
  const controller = new AbortController();
  const abortFromParent = () => controller.abort();

  if (signal.aborted) {
    controller.abort();
  } else {
    signal.addEventListener('abort', abortFromParent, { once: true });
  }

  const run = async () => {
    let attempt = 0;

    while (!controller.signal.aborted) {
      const token = getToken();
      if (!token) {
        // Signed out between attempts: there is nothing to subscribe to.
        return;
      }

      try {
        const response = await fetch(`${resolveBaseUrl()}/events`, {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'text/event-stream',
          },
          signal: controller.signal,
        });

        if (response.status === 401 || response.status === 403) {
          // The access token expired mid-session: rotate the pair through the
          // shared refresh path and reconnect with the new bearer. If the
          // refresh cannot mint a different token, stop instead of hammering
          // the endpoint with the same expired credential.
          try {
            await refreshAccessToken();
          } catch {
            return;
          }
          if (getToken() === token) {
            return;
          }
          continue;
        }

        if (!response.ok || !response.body) {
          throw new Error(`Live event stream failed with status ${response.status}`);
        }

        attempt = 0;
        await consumeStream(response.body, onTopics, controller.signal);
      } catch {
        if (controller.signal.aborted) {
          return;
        }
      }

      if (controller.signal.aborted) {
        return;
      }

      const delay = Math.min(INITIAL_BACKOFF_MS * 2 ** attempt, MAX_BACKOFF_MS);
      attempt += 1;
      await sleep(delay, controller.signal);
    }
  };

  void run();

  return {
    disconnect() {
      signal.removeEventListener('abort', abortFromParent);
      controller.abort();
    },
  };
}
