import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { allowedOrigins } from '../../src/config/env.js';
import { createSession, readHeaders } from '../helpers/session.js';

const ORIGIN = allowedOrigins()[0] ?? 'http://localhost:5173';
const TENANT_A = '64b7f0c2f1a2b3c4d5e6f701';

type App = ReturnType<typeof buildApp>;

function refresh(app: App) {
  return request(app).post('/auth/refresh').set('Origin', ORIGIN).send({});
}

describe('rate limiting defaults', () => {
  it('stays disabled in tests unless a suite opts in', async () => {
    const app = buildApp({ apiBasePath: '' });

    // Above the production auth default (20/min) so any accidental enable trips.
    for (let i = 0; i < 25; i += 1) {
      expect((await refresh(app)).status).not.toBe(429);
    }
  });
});

describe('auth rate limiting', () => {
  it('returns 429 with Retry-After after the burst limit', async () => {
    const app = buildApp({ rateLimit: { enabled: true, authMax: 2, authWindowMs: 60_000 } });

    expect((await refresh(app)).status).toBe(401);
    expect((await refresh(app)).status).toBe(401);

    const blocked = await refresh(app);

    expect(blocked.status).toBe(429);
    expect(blocked.headers['retry-after']).toMatch(/^\d+$/);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(blocked.body.error.message).toContain('Demasiadas solicitudes');
  });

  it('shares one bucket across the unauthenticated auth routes', async () => {
    const app = buildApp({ rateLimit: { enabled: true, authMax: 1, authWindowMs: 60_000 } });

    expect((await refresh(app)).status).not.toBe(429);

    const logout = await request(app).post('/auth/logout').set('Origin', ORIGIN).send({});

    expect(logout.status).toBe(429);
    expect(logout.body.error.code).toBe('RATE_LIMITED');
  });

  it('uses a separate bucket per client IP when the proxy is trusted', async () => {
    const app = buildApp({
      trustProxy: true,
      rateLimit: { enabled: true, authMax: 1, authWindowMs: 60_000 },
    });

    const call = (ip: string) => refresh(app).set('X-Forwarded-For', ip);

    expect((await call('203.0.113.10')).status).toBe(401);
    expect((await call('203.0.113.10')).status).toBe(429);
    expect((await call('203.0.113.11')).status).toBe(401);
    expect((await call('203.0.113.11')).status).toBe(429);
  });

  it('resets the counter when the window elapses', async () => {
    let clock = 1_000;
    const app = buildApp({
      rateLimit: { enabled: true, authMax: 1, authWindowMs: 5_000, now: () => clock },
    });

    expect((await refresh(app)).status).toBe(401);
    expect((await refresh(app)).status).toBe(429);

    clock = 6_000;
    expect((await refresh(app)).status).toBe(401);
  });
});

describe('QR lookup rate limiting', () => {
  it('throttles scanned lookups per client IP', async () => {
    const app = buildApp({
      apiBasePath: '',
      rateLimit: { enabled: true, qrMax: 2, qrWindowMs: 60_000 },
    });
    const session = await createSession({
      userId: '64b7f0c2f1a2b3c4d5e6f811',
      email: 'reception@test.local',
      name: 'Reception',
      tenantId: TENANT_A,
      roles: ['reception'],
    });

    // A malformed token fails validation (400) before the controller hits the DB.
    const scan = () => request(app).get('/users/by-qr/not-a-token').set(readHeaders(session));

    expect((await scan()).status).toBe(400);
    expect((await scan()).status).toBe(400);

    const blocked = await scan();

    expect(blocked.status).toBe(429);
    expect(blocked.headers['retry-after']).toMatch(/^\d+$/);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });
});
