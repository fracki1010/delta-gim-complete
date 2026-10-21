import type { CookieOptions } from 'express';

/** Cookie names crossing the browser/server boundary. */
export const COOKIE_NAMES = {
  access: 'dg_access',
  refresh: 'dg_refresh',
  csrf: 'csrf_token',
} as const;

export interface CookieConfig {
  secure: boolean;
  domain?: string;
  accessTtlMs: number;
  refreshTtlMs: number;
}

export interface CookieOptionsInput {
  secure: boolean;
  domain?: string;
  maxAgeMs: number;
  httpOnly: boolean;
}

/**
 * Single source of truth for session cookie flags.
 * `SameSite=Lax` plus a same-origin deployment keeps CSRF exposure minimal;
 * the double-submit token adds defence in depth.
 */
export function createCookieOptions(input: CookieOptionsInput): CookieOptions {
  return {
    httpOnly: input.httpOnly,
    secure: input.secure,
    sameSite: 'lax',
    path: '/',
    maxAge: input.maxAgeMs,
    ...(input.domain ? { domain: input.domain } : {}),
  };
}

/** Access cookie: httpOnly, short-lived. */
export function accessCookieOptions(config: CookieConfig): CookieOptions {
  return createCookieOptions({
    secure: config.secure,
    domain: config.domain,
    maxAgeMs: config.accessTtlMs,
    httpOnly: true,
  });
}

/** Refresh cookie: httpOnly, rotated on every refresh. */
export function refreshCookieOptions(config: CookieConfig): CookieOptions {
  return createCookieOptions({
    secure: config.secure,
    domain: config.domain,
    maxAgeMs: config.refreshTtlMs,
    httpOnly: true,
  });
}

/** CSRF cookie: readable by the frontend so it can echo the value in a header. */
export function csrfCookieOptions(config: CookieConfig): CookieOptions {
  return createCookieOptions({
    secure: config.secure,
    domain: config.domain,
    maxAgeMs: config.refreshTtlMs,
    httpOnly: false,
  });
}

/**
 * Options for clearing a cookie. Flags must match the ones used when setting it,
 * otherwise the browser keeps the original cookie.
 */
export function clearCookieOptions(
  config: Pick<CookieConfig, 'secure' | 'domain'>,
  httpOnly: boolean,
): CookieOptions {
  return {
    httpOnly,
    secure: config.secure,
    sameSite: 'lax',
    path: '/',
    ...(config.domain ? { domain: config.domain } : {}),
  };
}
