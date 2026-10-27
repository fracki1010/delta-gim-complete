import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiFetch, resolveBaseUrl } from '../src/lib/api-client';

interface FakeResponseInit {
  status?: number;
  body: unknown;
  contentType?: string;
}

function fakeResponse({ status = 200, body, contentType = 'application/json' }: FakeResponseInit) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: String(status),
    headers: {
      get: (name: string) => (name.toLowerCase() === 'content-type' ? contentType : null),
    },
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  } as unknown as Response;
}

function stubFetch(response: Response) {
  const spy = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', spy);
  return spy;
}

describe('api-client', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('parses and returns a JSON response on success', async () => {
    stubFetch(fakeResponse({ body: { status: 'ok' } }));

    await expect(apiFetch<{ status: string }>('/health')).resolves.toEqual({ status: 'ok' });
  });

  it('normalizes the backend error envelope into an ApiError', async () => {
    stubFetch(
      fakeResponse({
        status: 400,
        body: { error: { code: 'VALIDATION_ERROR', message: 'bad input', details: { f: 1 } } },
      }),
    );

    await expect(apiFetch('/thing')).rejects.toBeInstanceOf(ApiError);
    await expect(apiFetch('/thing')).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'bad input',
    });
  });

  it('throws an ApiError when the error body is not the backend envelope', async () => {
    stubFetch(fakeResponse({ status: 500, body: 'boom', contentType: 'text/plain' }));

    await expect(apiFetch('/thing')).rejects.toMatchObject({ status: 500, code: 'HTTP_ERROR' });
  });

  it('falls back to the relative /api path when VITE_API_URL is unset', () => {
    expect(resolveBaseUrl()).toBe('/api');
  });

  it('uses VITE_API_URL as the base when the Firebase build defines it', async () => {
    vi.stubEnv('VITE_API_URL', 'https://delta.padexa.online/api');
    const spy = stubFetch(fakeResponse({ body: {} }));

    await apiFetch('/health');

    expect(resolveBaseUrl()).toBe('https://delta.padexa.online/api');
    expect(spy).toHaveBeenCalledWith('https://delta.padexa.online/api/health', expect.anything());
  });

  it('prefixes requests with the resolved base URL', async () => {
    const spy = stubFetch(fakeResponse({ body: {} }));

    await apiFetch('/health');

    expect(spy).toHaveBeenCalledWith('/api/health', expect.anything());
  });
});
