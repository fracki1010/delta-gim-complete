import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';

describe('security headers', () => {
  it('adds the baseline headers and no-store to API responses', async () => {
    const app = buildApp({ apiBasePath: '/api' });

    const response = await request(app).get('/api/auth/me');

    expect(response.status).toBe(401);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('DENY');
    expect(response.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(response.headers['permissions-policy']).toContain('camera=(self)');
    expect(response.headers['cross-origin-opener-policy']).toBe('same-origin');
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('keeps the baseline headers on root probes without no-store', async () => {
    const app = buildApp({ apiBasePath: '/api' });

    const response = await request(app).get('/health');

    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('DENY');
    expect(response.headers['cache-control']).not.toBe('no-store');
  });
});
