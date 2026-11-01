import { afterEach, describe, expect, it, vi } from 'vitest';
import { getHealth } from '../src/features/health/api';

function stubFetch(body: unknown, status = 200) {
  const spy = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    }),
  );
  vi.stubGlobal('fetch', spy);
  return spy;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('health api', () => {
  it('calls the backend root instead of the /api prefix', async () => {
    const spy = stubFetch({
      status: 'ok',
      database: 'connected',
      uptime: 1,
      timestamp: new Date().toISOString(),
    });

    await getHealth();

    expect(spy).toHaveBeenCalledWith('/health', expect.anything());
  });

  it('keeps the /api suffix out of an absolute base URL', async () => {
    vi.stubEnv('VITE_API_URL', 'https://delta.padexa.online/api');
    const spy = stubFetch({
      status: 'ok',
      database: 'connected',
      uptime: 1,
      timestamp: new Date().toISOString(),
    });

    await getHealth();

    expect(spy).toHaveBeenCalledWith('https://delta.padexa.online/health', expect.anything());
  });

  it('returns the degraded document from a 503 probe', async () => {
    stubFetch(
      {
        status: 'degraded',
        database: 'disconnected',
        uptime: 2,
        timestamp: '2026-01-01T00:00:00Z',
      },
      503,
    );

    await expect(getHealth()).resolves.toMatchObject({
      status: 'degraded',
      database: 'disconnected',
    });
  });
});
