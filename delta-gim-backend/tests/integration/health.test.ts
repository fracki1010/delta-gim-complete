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

describe('GET /health', () => {
  it('reports overall status and database readiness', async () => {
    const response = await request(buildApp()).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'ok', database: 'connected' });
    expect(typeof response.body.uptime).toBe('number');
    expect(typeof response.body.timestamp).toBe('string');
  });
});

describe('GET /health when the database is down', () => {
  it('fails the probe (503) instead of reporting a healthy API', async () => {
    await disconnect();

    const app = buildApp();
    const [health, ready] = await Promise.all([
      request(app).get('/health'),
      request(app).get('/ready'),
    ]);

    expect(health.status).toBe(503);
    expect(health.body).toMatchObject({ status: 'degraded', database: 'disconnected' });
    expect(typeof health.body.uptime).toBe('number');
    expect(ready.status).toBe(503);
    expect(ready.body).toMatchObject({ status: 'not_ready' });
  });
});
