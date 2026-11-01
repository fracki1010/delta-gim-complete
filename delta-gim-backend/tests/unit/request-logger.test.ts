import { EventEmitter } from 'node:events';

import type { Request, Response } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { logger } from '../../src/lib/logger.js';
import { requestLogger } from '../../src/middleware/request-logger.js';

interface FakeRequestOptions {
  method?: string;
  originalUrl: string;
  baseUrl?: string;
  routePath?: string;
}

function fakeRequest({
  method = 'GET',
  originalUrl,
  baseUrl = '',
  routePath,
}: FakeRequestOptions): Request {
  return {
    method,
    originalUrl,
    baseUrl,
    ...(routePath ? { route: { path: routePath } } : {}),
  } as unknown as Request;
}

function fakeResponse(statusCode = 200): Response {
  const response = new EventEmitter() as EventEmitter & { statusCode: number };
  response.statusCode = statusCode;
  return response as unknown as Response;
}

/** Run the middleware and resolve with the object passed to the logger. */
async function logRequest(request: Request, statusCode = 200): Promise<Record<string, unknown>> {
  const spy = vi.spyOn(logger, 'info');
  const response = fakeResponse(statusCode);
  const next = vi.fn();

  requestLogger(request, response, next);
  expect(next).toHaveBeenCalledTimes(1);

  response.emit('finish');

  expect(spy).toHaveBeenCalledTimes(1);
  return spy.mock.calls[0]?.[0] as Record<string, unknown>;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('requestLogger', () => {
  it('logs the matched route pattern instead of the QR token and query values', async () => {
    const entry = await logRequest(
      fakeRequest({
        originalUrl: '/api/users/by-qr/deadbeefcafebabe?search=ana+maria',
        baseUrl: '/api/users',
        routePath: '/by-qr/:token',
      }),
    );

    expect(entry).toMatchObject({
      method: 'GET',
      route: '/api/users/by-qr/:token',
      status: 200,
      durationMs: expect.any(Number),
    });

    const serialized = JSON.stringify(entry);
    expect(serialized).not.toContain('deadbeefcafebabe');
    expect(serialized).not.toContain('ana');
    expect(serialized).not.toContain('maria');
  });

  it('drops query values when no route matched', async () => {
    const entry = await logRequest(
      fakeRequest({ originalUrl: '/api/users?search=ana+maria' }),
      404,
    );

    expect(entry).toMatchObject({ route: '/api/users', status: 404 });
    expect(JSON.stringify(entry)).not.toContain('ana');
  });

  it('normalizes the trailing slash of a router root', async () => {
    const entry = await logRequest(
      fakeRequest({ originalUrl: '/health', baseUrl: '/health', routePath: '/' }),
    );

    expect(entry.route).toBe('/health');
  });
});
