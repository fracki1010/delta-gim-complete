import express, { type Express } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { errorHandler } from '../../src/middleware/error-handler.js';
import {
  RATE_LIMITED_CODE,
  RATE_LIMITED_MESSAGE,
  createRateLimiter,
  type RateLimitOptions,
} from '../../src/middleware/rate-limit.js';

/** Minimal app that exercises the limiter and the real error envelope. */
function probeApp(options: RateLimitOptions): Express {
  const app = express();
  app.get('/probe', createRateLimiter(options), (_req, res) => {
    res.json({ ok: true });
  });
  app.use(errorHandler);
  return app;
}

describe('createRateLimiter', () => {
  it('returns 429 with Retry-After once the burst exceeds the limit', async () => {
    const app = probeApp({ bucket: 'burst', max: 3, windowMs: 60_000, now: () => 0 });

    for (let i = 0; i < 3; i += 1) {
      expect((await request(app).get('/probe')).status).toBe(200);
    }

    const blocked = await request(app).get('/probe');

    expect(blocked.status).toBe(429);
    expect(blocked.headers['retry-after']).toBe('60');
    expect(blocked.body.error.code).toBe(RATE_LIMITED_CODE);
    expect(blocked.body.error.message).toBe(RATE_LIMITED_MESSAGE);
  });

  it('resets the counter when the window elapses', async () => {
    let clock = 0;
    const app = probeApp({ bucket: 'reset', max: 1, windowMs: 1_000, now: () => clock });

    expect((await request(app).get('/probe')).status).toBe(200);

    const blocked = await request(app).get('/probe');
    expect(blocked.status).toBe(429);
    expect(blocked.headers['retry-after']).toBe('1');

    clock = 1_000;
    expect((await request(app).get('/probe')).status).toBe(200);
  });

  it('keeps an independent bucket per client key', async () => {
    const app = probeApp({
      bucket: 'per-client',
      max: 1,
      windowMs: 60_000,
      now: () => 0,
      key: (req) => String(req.headers['x-client-ip'] ?? 'unknown'),
    });

    const call = (client: string) => request(app).get('/probe').set('X-Client-Ip', client);

    expect((await call('203.0.113.10')).status).toBe(200);
    expect((await call('203.0.113.10')).status).toBe(429);
    expect((await call('203.0.113.11')).status).toBe(200);
    expect((await call('203.0.113.11')).status).toBe(429);
  });

  it('passes every request through when disabled', async () => {
    const app = probeApp({ bucket: 'disabled', max: 1, windowMs: 60_000, enabled: false });

    for (let i = 0; i < 5; i += 1) {
      const response = await request(app).get('/probe');
      expect(response.status).toBe(200);
      expect(response.headers['retry-after']).toBeUndefined();
    }
  });
});
