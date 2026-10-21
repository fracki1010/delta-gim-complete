import { afterEach, describe, expect, it, vi } from 'vitest';
import { AUTH_EXPIRED_EVENT, ApiError, CSRF_COOKIE_NAME, apiFetch } from '../src/lib/api-client';

interface FakeResponseInit {
  status?: number;
  body?: unknown;
  contentType?: string;
}

function fakeResponse({
  status = 200,
  body = {},
  contentType = 'application/json',
}: FakeResponseInit = {}) {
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

function unauthorized() {
  return fakeResponse({
    status: 401,
    body: { error: { code: 'AUTH_REQUIRED', message: 'Authentication required' } },
  });
}

function stubFetch(...responses: Response[]) {
  const spy = vi.fn();
  for (const response of responses) {
    spy.mockResolvedValueOnce(response);
  }
  vi.stubGlobal('fetch', spy);
  return spy;
}

function clearCsrfCookie() {
  document.cookie = `${CSRF_COOKIE_NAME}=; Max-Age=0; path=/`;
}

describe('api-client auth behaviour', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    clearCsrfCookie();
  });

  it('sends cookies with every request', async () => {
    const spy = stubFetch(fakeResponse({ body: { status: 'ok' } }));

    await apiFetch('/health');

    const [, init] = spy.mock.calls[0] as [string, RequestInit];
    expect(init.credentials).toBe('include');
  });

  it('attaches the CSRF header on mutations using the readable cookie', async () => {
    document.cookie = `${CSRF_COOKIE_NAME}=csrf-token-123; path=/`;
    const spy = stubFetch(fakeResponse({ body: {} }));

    await apiFetch('/invitations', { method: 'POST', body: JSON.stringify({ email: 'a@b.c' }) });

    const [, init] = spy.mock.calls[0] as [string, RequestInit];
    expect(init.headers).toMatchObject({ 'X-CSRF-Token': 'csrf-token-123' });
  });

  it('does not attach the CSRF header on safe requests', async () => {
    document.cookie = `${CSRF_COOKIE_NAME}=csrf-token-123; path=/`;
    const spy = stubFetch(fakeResponse({ body: {} }));

    await apiFetch('/health');

    const [, init] = spy.mock.calls[0] as [string, RequestInit];
    expect(init.headers).not.toHaveProperty('X-CSRF-Token');
  });

  it('refreshes once and retries concurrent requests after a 401', async () => {
    const spy = stubFetch(
      unauthorized(),
      unauthorized(),
      fakeResponse({ body: { user: {} } }),
      fakeResponse({ body: { first: true } }),
      fakeResponse({ body: { second: true } }),
    );

    const [first, second] = await Promise.all([
      apiFetch<{ first: boolean }>('/a'),
      apiFetch<{ second: boolean }>('/b'),
    ]);

    expect(first).toEqual({ first: true });
    expect(second).toEqual({ second: true });

    const refreshCalls = spy.mock.calls.filter(([url]) => url === '/api/auth/refresh');
    expect(refreshCalls).toHaveLength(1);
    expect(spy).toHaveBeenCalledTimes(5);
  });

  it('surfaces an auth-expired error and emits the event when refresh fails', async () => {
    stubFetch(unauthorized(), unauthorized());
    const listener = vi.fn();
    window.addEventListener(AUTH_EXPIRED_EVENT, listener);

    await expect(apiFetch('/a')).rejects.toMatchObject({ code: 'AUTH_EXPIRED' });
    expect(listener).toHaveBeenCalledTimes(1);

    window.removeEventListener(AUTH_EXPIRED_EVENT, listener);
  });

  it('never refreshes while signing in', async () => {
    const spy = stubFetch(unauthorized());

    await expect(
      apiFetch('/auth/google', { method: 'POST', body: JSON.stringify({ credential: 'x' }) }),
    ).rejects.toBeInstanceOf(ApiError);

    expect(spy).toHaveBeenCalledTimes(1);
  });
});
