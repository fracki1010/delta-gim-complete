import express from 'express';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { buildApp } from '../../src/app.js';
import { AppError } from '../../src/errors/app-error.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { errorHandler } from '../../src/middleware/error-handler.js';
import { notFound } from '../../src/middleware/not-found.js';
import { validate } from '../../src/middleware/validate.js';

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
});

afterAll(async () => {
  await disconnect();
  await mongo.stop();
});

function buildProbeApp(): express.Express {
  const app = express();
  app.use(express.json());

  app.get('/boom', () => {
    throw new AppError(418, 'TEAPOT', 'short and stout');
  });
  app.get('/async-boom', async () => {
    throw new AppError(503, 'UNAVAILABLE', 'dependency down');
  });
  app.get('/unexpected', () => {
    throw new Error('secret internal detail');
  });
  app.post('/validated', validate({ body: z.object({ name: z.string().min(1) }) }), (req, res) => {
    res.json({ ok: true, name: (req.body as { name: string }).name });
  });

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

describe('unmapped routes', () => {
  it('returns a structured JSON 404 envelope from the real app', async () => {
    const response = await request(buildApp()).get('/definitely-not-a-route');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
    expect(response.body.error.message).toContain('/definitely-not-a-route');
  });
});

describe('central error handling', () => {
  const app = buildProbeApp();

  it('maps AppError to its status and code', async () => {
    const response = await request(app).get('/boom');

    expect(response.status).toBe(418);
    expect(response.body).toEqual({ error: { code: 'TEAPOT', message: 'short and stout' } });
  });

  it('handles async rejections natively (Express 5)', async () => {
    const response = await request(app).get('/async-boom');

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('UNAVAILABLE');
  });

  it('keeps unexpected errors opaque so internals do not leak', async () => {
    const response = await request(app).get('/unexpected');

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(response.body)).not.toContain('secret internal detail');
  });
});

describe('route-boundary validation', () => {
  const app = buildProbeApp();

  it('rejects invalid input with a 400 before the controller', async () => {
    const response = await request(app).post('/validated').send({});

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(response.body.error.details)).toBe(true);
  });

  it('lets valid input reach the controller', async () => {
    const response = await request(app).post('/validated').send({ name: 'Ada' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true, name: 'Ada' });
  });
});
