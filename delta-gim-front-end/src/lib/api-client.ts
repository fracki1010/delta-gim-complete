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

/** Readable CSRF cookie set by the backend alongside the httpOnly session cookies. */
export const CSRF_COOKIE_NAME = 'csrf_token';

/** Relative fallback used in development via the `/api` Vite proxy. */
const FALLBACK_BASE_URL = '/api';

/** Methods that mutate state and therefore require the double-submit CSRF header. */
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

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

/** Read a non-httpOnly cookie (the CSRF token) from `document.cookie`. */
export function readCookie(name: string): string | null {
  if (typeof document === 'undefined') {
    return null;
  }

  for (const entry of document.cookie.split(';')) {
    const [cookieName, ...rest] = entry.trim().split('=');
    if (cookieName === name) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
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

function csrfHeaders(method: string): Record<string, string> {
  if (!MUTATING_METHODS.has(method)) {
    return {};
  }
  const token = readCookie(CSRF_COOKIE_NAME);
  return token ? { 'X-CSRF-Token': token } : {};
}

/**
 * Single HTTP round-trip. Always sends cookies so the httpOnly session is used,
 * and attaches the readable CSRF token on mutations.
 */
async function perform<T>(path: string, init: RequestInit | undefined, method: string): Promise<T> {
  const response = await fetch(buildUrl(path), {
    ...init,
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...csrfHeaders(method),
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

let refreshPromise: Promise<void> | null = null;

/**
 * Refresh the session once for all concurrent callers. The backend rotates the
 * refresh cookie on success, so parallel refreshes would revoke each other.
 */
function refreshSession(): Promise<void> {
  refreshPromise ??= (async () => {
    try {
      await perform<unknown>('/auth/refresh', { method: 'POST' }, 'POST');
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

function notifyAuthExpired(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
  }
}

/**
 * Thin JSON fetch wrapper. Sends cookies, parses the response, normalizes any
 * non-2xx response into a thrown {@link ApiError}, and on a `401` refreshes the
 * session once before retrying the original request.
 */
export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? 'GET').toUpperCase();

  try {
    return await perform<T>(path, init, method);
  } catch (error) {
    const canRetry =
      error instanceof ApiError &&
      error.status === 401 &&
      !REFRESH_EXEMPT_PATHS.has(requestPathname(path));

    if (!canRetry) {
      throw error;
    }

    try {
      await refreshSession();
    } catch {
      notifyAuthExpired();
      throw new ApiError(401, 'AUTH_EXPIRED', 'La sesión expiró');
    }

    try {
      return await perform<T>(path, init, method);
    } catch (retryError) {
      if (retryError instanceof ApiError && retryError.status === 401) {
        notifyAuthExpired();
        throw new ApiError(401, 'AUTH_EXPIRED', 'La sesión expiró');
      }
      throw retryError;
    }
  }
}
