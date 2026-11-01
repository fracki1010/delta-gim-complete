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

interface RefreshResponse {
  accessToken: string;
  refreshToken: string;
}

let refreshPromise: Promise<void> | null = null;

/**
 * Exchange the persisted refresh token for a new pair and store it. The backend
 * rotates the refresh token, so parallel refreshes would revoke each other.
 */
async function refreshTokens(): Promise<void> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) {
    throw new ApiError(401, 'AUTH_EXPIRED', 'La sesión expiró');
  }

  const session = await perform<RefreshResponse>('/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken }),
  });

  setTokens(session);
}

/** Single-flight wrapper: concurrent 401s share one refresh round-trip. */
function refreshSessionOnce(): Promise<void> {
  refreshPromise ??= refreshTokens().finally(() => {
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
export function refreshAccessToken(): Promise<void> {
  return refreshSessionOnce();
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
    } catch {
      clearTokens();
      notifyAuthExpired();
      throw new ApiError(401, 'AUTH_EXPIRED', 'La sesión expiró');
    }

    try {
      return await perform<T>(path, init);
    } catch (retryError) {
      if (retryError instanceof ApiError && retryError.status === 401) {
        clearTokens();
        notifyAuthExpired();
        throw new ApiError(401, 'AUTH_EXPIRED', 'La sesión expiró');
      }
      throw retryError;
    }
  }
}
