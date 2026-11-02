import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTH_EXPIRED_EVENT, ApiError, apiFetch, refreshAccessToken } from '../src/lib/api-client';
import { SessionUnavailableError, bootstrapSession } from '../src/features/auth/api';
import type { AuthUser } from '../src/features/auth/types';
import {
  REFRESH_TOKEN_STORAGE_KEY,
  clearTokens,
  getAccessToken,
  getRefreshToken,
  setTokens,
} from '../src/features/auth/token-store';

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

function headersOf(spy: ReturnType<typeof stubFetch>, call: number): Record<string, string> {
  const [, init] = spy.mock.calls[call] as [string, RequestInit];
  return init.headers as Record<string, string>;
}

describe('api-client auth behaviour', () => {
  beforeEach(() => {
    clearTokens();
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    clearTokens();
    localStorage.clear();
  });

  it('attaches the bearer token when signed in', async () => {
    setTokens({ accessToken: 'access-123', refreshToken: 'refresh-123' });
    const spy = stubFetch(fakeResponse({ body: { status: 'ok' } }));

    await apiFetch('/health');

    expect(headersOf(spy, 0)).toMatchObject({ Authorization: 'Bearer access-123' });
  });

  it('does not attach an Authorization header for guests', async () => {
    const spy = stubFetch(fakeResponse({ body: {} }));

    await apiFetch('/health');

    expect(headersOf(spy, 0)).not.toHaveProperty('Authorization');
  });

  it('does not depend on ambient cookies', async () => {
    const spy = stubFetch(fakeResponse({ body: {} }));

    await apiFetch('/health');

    const [, init] = spy.mock.calls[0] as [string, RequestInit];
    expect(init.credentials).toBeUndefined();
  });

  it('refreshes once and retries concurrent requests after a 401', async () => {
    setTokens({ accessToken: 'expired', refreshToken: 'refresh-1' });
    const spy = stubFetch(
      unauthorized(),
      unauthorized(),
      fakeResponse({ body: { accessToken: 'fresh', refreshToken: 'refresh-2' } }),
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

    const [, refreshInit] = refreshCalls[0] as [string, RequestInit];
    expect(refreshInit.body).toBe(JSON.stringify({ refreshToken: 'refresh-1' }));

    // The retries use the newly issued access token.
    expect(headersOf(spy, 3)).toMatchObject({ Authorization: 'Bearer fresh' });
    expect(headersOf(spy, 4)).toMatchObject({ Authorization: 'Bearer fresh' });

    expect(getAccessToken()).toBe('fresh');
    expect(getRefreshToken()).toBe('refresh-2');
    expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('refresh-2');
  });

  it('surfaces an auth-expired error, clears tokens, and emits the event when refresh fails', async () => {
    setTokens({ accessToken: 'expired', refreshToken: 'refresh-1' });
    stubFetch(unauthorized(), unauthorized());
    const listener = vi.fn();
    window.addEventListener(AUTH_EXPIRED_EVENT, listener);

    await expect(apiFetch('/a')).rejects.toMatchObject({ code: 'AUTH_EXPIRED' });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();

    window.removeEventListener(AUTH_EXPIRED_EVENT, listener);
  });

  it('treats a 401 without a stored refresh token as an expired session', async () => {
    const spy = stubFetch(unauthorized());
    const listener = vi.fn();
    window.addEventListener(AUTH_EXPIRED_EVENT, listener);

    await expect(apiFetch('/a')).rejects.toMatchObject({ code: 'AUTH_EXPIRED' });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledTimes(1);

    window.removeEventListener(AUTH_EXPIRED_EVENT, listener);
  });

  it('never refreshes while using an auth endpoint', async () => {
    const spy = stubFetch(unauthorized());

    await expect(
      apiFetch('/auth/google', { method: 'POST', body: JSON.stringify({ credential: 'x' }) }),
    ).rejects.toBeInstanceOf(ApiError);

    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe('bootstrapSession resilience', () => {
  beforeEach(() => {
    clearTokens();
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    clearTokens();
    localStorage.clear();
  });

  it('keeps the refresh token when the API fails with a 5xx', async () => {
    setTokens({ accessToken: 'access-1', refreshToken: 'refresh-1' });
    stubFetch(
      fakeResponse({
        status: 503,
        body: { error: { code: 'SERVICE_UNAVAILABLE', message: 'database down' } },
      }),
    );

    await expect(bootstrapSession()).rejects.toBeInstanceOf(SessionUnavailableError);

    expect(getRefreshToken()).toBe('refresh-1');
  });

  it('keeps the refresh token when the network is unreachable', async () => {
    setTokens({ accessToken: 'access-1', refreshToken: 'refresh-1' });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    await expect(bootstrapSession()).rejects.toBeInstanceOf(SessionUnavailableError);

    expect(getRefreshToken()).toBe('refresh-1');
  });

  it('clears the tokens when the server rejects the refresh token with 401', async () => {
    setTokens({ accessToken: 'access-1', refreshToken: 'refresh-1' });
    stubFetch(unauthorized());

    await expect(bootstrapSession()).resolves.toBeNull();

    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
  });
});

describe('shared refresh single-flight', () => {
  const restoredUser: AuthUser = {
    id: 'user-1',
    email: 'member@example.com',
    displayName: 'Member',
    avatarUrl: null,
    roles: ['member'],
    tenantId: 'tenant-1',
    status: 'active',
  };

  beforeEach(() => {
    clearTokens();
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    clearTokens();
    localStorage.clear();
  });

  it('shares one refresh between bootstrap and a concurrent 401 retry', async () => {
    setTokens({ accessToken: 'expired', refreshToken: 'refresh-1' });

    const spy = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/auth/refresh') {
        return fakeResponse({
          body: { user: restoredUser, accessToken: 'fresh', refreshToken: 'refresh-2' },
        });
      }

      const headers = (init?.headers ?? {}) as Record<string, string>;
      if (headers.Authorization === 'Bearer fresh') {
        return fakeResponse({ body: { ok: true } });
      }

      return unauthorized();
    });
    vi.stubGlobal('fetch', spy);

    const [restored, payload] = await Promise.all([
      bootstrapSession(),
      apiFetch<{ ok: boolean }>('/protected'),
    ]);

    expect(restored).toEqual(restoredUser);
    expect(payload).toEqual({ ok: true });

    const refreshCalls = spy.mock.calls.filter(([url]) => url === '/api/auth/refresh');
    expect(refreshCalls).toHaveLength(1);
    expect(getAccessToken()).toBe('fresh');
    expect(getRefreshToken()).toBe('refresh-2');
  });

  it('coalesces a burst of refreshes during the cooldown window', async () => {
    setTokens({ accessToken: 'access-1', refreshToken: 'refresh-1' });
    const spy = stubFetch(
      fakeResponse({ body: { accessToken: 'fresh', refreshToken: 'refresh-2' } }),
    );

    await refreshAccessToken();
    await refreshAccessToken();

    expect(spy).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBe('fresh');
    expect(getRefreshToken()).toBe('refresh-2');
  });
});
