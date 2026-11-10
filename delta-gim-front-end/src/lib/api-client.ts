import type { AuthUser } from '../features/auth/types';
import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  setTokens,
} from '../features/auth/token-store';

/** Error envelope returned by the backend for any non-2xx response. */
export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

/** Normalized error thrown by the API client for failed requests. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Window event dispatched when the session can no longer be refreshed. */
export const AUTH_EXPIRED_EVENT = 'auth:expired';

/** True for the synthetic error raised when the session can no longer be refreshed. */
export function isAuthExpiredError(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'AUTH_EXPIRED';
}

function isRefreshRejected(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 401 || error.status === 403);
}

/** End the local session and let the router-aware listener redirect to login. */
function expireSession(): void {
  clearTokens();
  notifyAuthExpired();
}

/** Relative fallback used in development via the `/api` Vite proxy. */
const FALLBACK_BASE_URL = '/api';

/** Auth endpoints must never trigger the refresh-retry loop. */
const REFRESH_EXEMPT_PATHS = new Set(['/auth/google', '/auth/refresh', '/auth/logout']);

/**
 * Resolve the API base URL from environment configuration.
 * `VITE_API_URL` wins when defined; otherwise requests use the relative
 * `/api` path that the Vite dev server proxies to the backend.
 */
export function resolveBaseUrl(): string {
  const configured = import.meta.env.VITE_API_URL;
  if (typeof configured === 'string' && configured.length > 0) {
    return configured.replace(/\/+$/, '');
  }
  return FALLBACK_BASE_URL;
}

function isApiErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const { error } = value as { error?: unknown };
  return (
    typeof error === 'object' &&
    error !== null &&
    typeof (error as { message?: unknown }).message === 'string'
  );
}

function requestPathname(path: string): string {
  try {
    return new URL(path, 'http://localhost').pathname;
  } catch {
    return path;
  }
}

function buildUrl(path: string): string {
  if (/^https?:\/\//.test(path)) {
    return path;
  }
  const baseUrl = resolveBaseUrl();
  return `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
}

/**
 * Single HTTP round-trip. Bearer auth is explicit, so requests carry the access
 * token in the `Authorization` header instead of ambient cookies.
 */
async function perform<T>(path: string, init: RequestInit | undefined): Promise<T> {
  const accessToken = getAccessToken();

  const response = await fetch(buildUrl(path), {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...init?.headers,
    },
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const isJson = response.headers.get('content-type')?.includes('application/json') ?? false;
  const payload: unknown = isJson ? await response.json() : await response.text();

  if (!response.ok) {
    if (isApiErrorBody(payload)) {
      throw new ApiError(
        response.status,
        payload.error.code,
        payload.error.message,
        payload.error.details,
      );
    }
    throw new ApiError(
      response.status,
      'HTTP_ERROR',
      typeof payload === 'string' && payload.length > 0 ? payload : response.statusText,
    );
  }

  return payload as T;
}

/** Token pair (plus actor) returned by `POST /auth/refresh`. */
export interface RefreshSessionPayload {
  user?: AuthUser;
  accessToken: string;
  refreshToken: string;
}

/**
 * After a successful rotation the freshly issued pair is reused for a short
 * window. A burst of `401`s from requests that were already in flight with the
 * previous access token therefore retries with the new bearer instead of
 * rotating the refresh token a second time.
 */
const REFRESH_COOLDOWN_MS = 10_000;

let refreshPromise: Promise<RefreshSessionPayload> | null = null;
let lastRefresh: { at: number; session: RefreshSessionPayload } | null = null;

/**
 * The last successful rotation, but only while its pair is still the persisted
 * one and the cooldown has not elapsed. Comparing the stored refresh token
 * makes logout, login, and test resets invalidate the cache automatically.
 */
function freshRotation(): RefreshSessionPayload | null {
  if (!lastRefresh) {
    return null;
  }

  if (Date.now() - lastRefresh.at >= REFRESH_COOLDOWN_MS) {
    return null;
  }

  return getRefreshToken() === lastRefresh.session.refreshToken ? lastRefresh.session : null;
}

/**
 * Exchange the persisted refresh token for a new pair and store it. The backend
 * rotates the refresh token, so parallel refreshes would revoke each other.
 */
async function performRefresh(): Promise<RefreshSessionPayload> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) {
    throw new ApiError(401, 'AUTH_EXPIRED', 'La sesión expiró');
  }

  const session = await perform<RefreshSessionPayload>('/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken }),
  });

  setTokens(session);
  lastRefresh = { at: Date.now(), session };
  return session;
}

/**
 * Single global refresh path. Bootstrap, the `apiFetch` 401 retry, and the SSE
 * reconnect all call this, so a reload can only ever issue one refresh. Every
 * waiter shares the same success payload or the same failure.
 */
export function refreshSessionOnce(): Promise<RefreshSessionPayload> {
  const cached = freshRotation();
  if (cached) {
    return Promise.resolve(cached);
  }

  refreshPromise ??= performRefresh()
    .catch((error: unknown) => {
      // Only a real rejection of the refresh credential ends the session. A
      // transient failure (network, 5xx) must keep the pair for a later retry.
      if (isRefreshRejected(error)) {
        expireSession();
      }
      throw error;
    })
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
}

/**
 * Refresh the persisted token pair through the shared single-flight path.
 * Exposed for transports that cannot use {@link apiFetch} (the SSE stream), so
 * they rotate the token exactly like every other request instead of retrying
 * with the same expired bearer.
 */
export async function refreshAccessToken(): Promise<void> {
  await refreshSessionOnce();
}

function notifyAuthExpired(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
  }
}

/**
 * Thin JSON fetch wrapper. Attaches the bearer token, parses the response,
 * normalizes any non-2xx response into a thrown {@link ApiError}, and on a `401`
 * refreshes the token pair once before retrying the original request.
 */
export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  try {
    return await perform<T>(path, init);
  } catch (error) {
    const canRetry =
      error instanceof ApiError &&
      error.status === 401 &&
      !REFRESH_EXEMPT_PATHS.has(requestPathname(path));

    if (!canRetry) {
      throw error;
    }

    try {
      await refreshSessionOnce();
    } catch (refreshError) {
      // The shared refresh path already expired the session on a real 401/403.
      if (isRefreshRejected(refreshError)) {
        throw new ApiError(401, 'AUTH_EXPIRED', 'La sesión expiró');
      }
      // Transient refresh failure: keep the session and surface the original
      // endpoint error instead of logging the actor out.
      throw error;
    }

    try {
      return await perform<T>(path, init);
    } catch (retryError) {
      if (retryError instanceof ApiError && retryError.status === 401) {
        expireSession();
        throw new ApiError(401, 'AUTH_EXPIRED', 'La sesión expiró');
      }
      throw retryError;
    }
  }
}
