import type { Express } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { createEventBus } from '../../src/live/event-bus.js';
import { createSession, readHeaders, type TestSession } from '../helpers/session.js';

const TENANT_A = '64b7f0c2f1a2b3c4d5e6f701';
const TENANT_B = '64b7f0c2f1a2b3c4d5e6f702';

async function member(tenantId: string, userId: string): Promise<TestSession> {
  return createSession({
    userId,
    email: `${userId}@live.test`,
    name: 'Live Member',
    tenantId,
    roles: ['member'],
  });
}

interface StreamEvent {
  headers: Record<string, string>;
  text: string;
}

interface EventStream {
  /** Resolves once the response headers are in, i.e. the listener is attached. */
  ready: Promise<void>;
  /** Resolves with the first complete SSE frame. */
  first: Promise<StreamEvent>;
  /** Aborts a stream that never produced an event. */
  close: () => void;
}

/**
 * Open an SSE request and abort it after the first frame.
 *
 * The production stream never ends on its own, so a normal Supertest assertion
 * would hang. A custom parser reads raw chunks and finalises the request as
 * soon as one complete frame arrives.
 */
function startEventStream(app: Express, session: TestSession): EventStream {
  let markReady!: () => void;
  const ready = new Promise<void>((resolve) => {
    markReady = resolve;
  });

  let settled = false;
  let resolveFirst!: (event: StreamEvent) => void;
  let rejectFirst!: (reason: unknown) => void;
  const first = new Promise<StreamEvent>((resolve, reject) => {
    resolveFirst = resolve;
    rejectFirst = reject;
  });

  const timeout = setTimeout(() => {
    if (settled) return;
    settled = true;
    rejectFirst(new Error('timed out waiting for a streamed event'));
  }, 5_000);
  timeout.unref();

  const live = request(app)
    .get('/api/events')
    .set(readHeaders(session))
    .buffer(true)
    .parse((res, callback) => {
      // The parser receives the raw Node response; the published types only
      // advertise the superagent wrapper, which omits `destroy`.
      const raw = res as unknown as {
        headers: Record<string, string>;
        setEncoding(encoding: BufferEncoding): void;
        on(event: 'data', listener: (chunk: string) => void): void;
        destroy(): void;
      };
      markReady();
      raw.setEncoding('utf8');

      let text = '';
      raw.on('data', (chunk: string) => {
        text += chunk;
        if (settled || !text.includes('\n\n')) return;

        settled = true;
        clearTimeout(timeout);
        callback(null, text);
        resolveFirst({ headers: raw.headers, text });
        raw.destroy();
      });
    });

  live.end(() => {});

  return {
    ready,
    first,
    close: () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      rejectFirst(new Error('stream closed before an event'));
      live.abort();
    },
  };
}

describe('GET /api/events', () => {
  it('requires authentication', async () => {
    const response = await request(buildApp({ apiBasePath: '/api' })).get('/api/events');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('AUTH_REQUIRED');
  });

  it('sets the streaming headers and writes the published topics', async () => {
    const bus = createEventBus();
    const app = buildApp({ apiBasePath: '/api', eventBus: bus });
    const session = await member(TENANT_A, '64b7f0c2f1a2b3c4d5e6f911');

    const stream = startEventStream(app, session);
    await stream.ready;

    bus.publish(TENANT_A, ['agenda', 'bookings']);
    const event = await stream.first;

    expect(event.headers['content-type']).toContain('text/event-stream');
    expect(event.headers['cache-control']).toBe('no-cache');
    expect(event.headers['connection']).toBe('keep-alive');
    expect(event.headers['x-accel-buffering']).toBe('no');
    expect(event.text).toContain('data: {"topics":["agenda","bookings"]}');

    stream.close();
  });

  it('does not stream another tenant events', async () => {
    const bus = createEventBus();
    const app = buildApp({ apiBasePath: '/api', eventBus: bus });
    const sessionA = await member(TENANT_A, '64b7f0c2f1a2b3c4d5e6f911');
    const sessionB = await member(TENANT_B, '64b7f0c2f1a2b3c4d5e6f921');

    const streamA = startEventStream(app, sessionA);
    const streamB = startEventStream(app, sessionB);
    await Promise.all([streamA.ready, streamB.ready]);

    bus.publish(TENANT_A, ['agenda']);
    const eventA = await streamA.first;
    expect(eventA.text).toContain('"topics":["agenda"]');

    // Tenant B must stay quiet even though its listener is already attached.
    const leaked = await Promise.race([
      streamB.first.then(() => 'leaked'),
      new Promise<string>((resolve) => setTimeout(() => resolve('quiet'), 200)),
    ]);
    expect(leaked).toBe('quiet');

    bus.publish(TENANT_B, ['passes']);
    const eventB = await streamB.first;
    expect(eventB.text).toContain('"topics":["passes"]');
    expect(eventB.text).not.toContain('agenda');

    streamA.close();
    streamB.close();
  });
});
