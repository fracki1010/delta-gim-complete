import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
});

afterAll(async () => {
  await disconnect();
  await mongo.stop();
});

describe('with a /api base path', () => {
  it('handles /api/auth/me through the auth router (401, never 404)', async () => {
    const response = await request(buildApp({ apiBasePath: '/api' })).get('/api/auth/me');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('AUTH_REQUIRED');
  });

  it('returns the structured 404 when the prefix is missing', async () => {
    const response = await request(buildApp({ apiBasePath: '/api' })).get('/auth/me');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('does not mount the feature router twice', async () => {
    const response = await request(buildApp({ apiBasePath: '/api' })).get('/api/api/auth/me');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('serves /health and /ready at the root, outside the prefix', async () => {
    const app = buildApp({ apiBasePath: '/api' });

    const [health, ready] = await Promise.all([
      request(app).get('/health'),
      request(app).get('/ready'),
    ]);

    expect(health.status).toBe(200);
    expect(health.body).toMatchObject({ status: 'ok', database: 'connected' });
    expect(ready.status).toBe(200);
    expect(ready.body).toMatchObject({ status: 'ready', database: 'connected' });
    expect(ready.body).not.toHaveProperty('uptime');
  });
});

describe('with an empty base path', () => {
  it('serves the proxy-stripped path', async () => {
    const response = await request(buildApp({ apiBasePath: '' })).get('/auth/me');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('AUTH_REQUIRED');
  });

  it('does not answer the prefixed path', async () => {
    const response = await request(buildApp({ apiBasePath: '' })).get('/api/auth/me');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });
});

describe('readiness when the database is down', () => {
  it('returns 503 instead of 200', async () => {
    await disconnect();

    const response = await request(buildApp({ apiBasePath: '/api' })).get('/ready');

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({ status: 'not_ready' });
  });
});
