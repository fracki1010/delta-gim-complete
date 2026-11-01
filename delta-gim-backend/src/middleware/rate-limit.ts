import type { Request, RequestHandler } from 'express';

import { AppError } from '../errors/app-error.js';

/** Spanish, user-facing error for a throttled client. */
export const RATE_LIMITED_MESSAGE = 'Demasiadas solicitudes. Inténtalo de nuevo más tarde.';

/** Stable error code mapped by the central error handler. */
export const RATE_LIMITED_CODE = 'RATE_LIMITED';

export interface RateLimitOptions {
  /** Requests allowed per key inside one window. */
  max: number;
  /** Window length in milliseconds. */
  windowMs: number;
  /**
   * Namespace for the bucket. Independent routes get independent counters even
   * when they are hit from the same client.
   */
  bucket: string;
  /** Bypass the limiter entirely (used by tests and disabled deployments). */
  enabled?: boolean;
  /** Injectable clock; defaults to `Date.now`. */
  now?: () => number;
  /** Override the client key; defaults to the trusted `req.ip`. */
  key?: (req: Request) => string;
}

interface WindowState {
  count: number;
  resetAt: number;
}

/** Prefer the proxy-aware client IP; fall back to the raw socket address. */
function defaultKey(req: Request): string {
  return req.ip ?? req.socket.remoteAddress ?? 'unknown';
}

/**
 * Build an in-process, fixed-window rate limiter.
 *
 * State lives in a per-limiter `Map` keyed by `bucket:client`, so no external
 * dependency or shared store is needed. When the window elapses the counter
 * starts over; expired entries are swept opportunistically once per window so
 * memory stays bounded without a background timer.
 *
 * A trip returns `429 RATE_LIMITED` through the central error handler and sets
 * `Retry-After` to the number of seconds until the current window resets.
 */
export function createRateLimiter(options: RateLimitOptions): RequestHandler {
  const { max, windowMs, bucket } = options;
  const enabled = options.enabled ?? true;
  const now = options.now ?? Date.now;
  const keyOf = options.key ?? defaultKey;

  // Invalid configuration must never accidentally lock clients out.
  if (
    !enabled ||
    !Number.isFinite(max) ||
    max <= 0 ||
    !Number.isFinite(windowMs) ||
    windowMs <= 0
  ) {
    return (_req, _res, next) => next();
  }

  const windows = new Map<string, WindowState>();
  let lastSweep = now();

  function sweep(current: number): void {
    if (current - lastSweep < windowMs) return;
    lastSweep = current;
    for (const [key, state] of windows) {
      if (state.resetAt <= current) windows.delete(key);
    }
  }

  return (req, res, next) => {
    const current = now();
    sweep(current);

    const key = `${bucket}:${keyOf(req)}`;
    let state = windows.get(key);

    if (!state || state.resetAt <= current) {
      state = { count: 0, resetAt: current + windowMs };
      windows.set(key, state);
    }

    if (state.count >= max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((state.resetAt - current) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return next(new AppError(429, RATE_LIMITED_CODE, RATE_LIMITED_MESSAGE));
    }

    state.count += 1;
    return next();
  };
}
