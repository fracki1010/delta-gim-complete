import type { RequestHandler } from 'express';

import { COOKIE_NAMES } from '../auth/cookies.js';
import { verifyCsrfToken } from '../auth/csrf.js';
import { allowedOrigins, env } from '../config/env.js';
import { AppError } from '../errors/app-error.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Authentication endpoints that bootstrap or tear down a session cannot carry a
 * pre-existing double-submit token. They still require a same-origin request.
 * Paths are compared AFTER stripping the configured API base prefix.
 */
const TOKEN_EXEMPT_PATHS = new Set(['/auth/google', '/auth/refresh', '/auth/logout']);

/**
 * A bearer token is presented explicitly by the client instead of riding along
 * with cookies, so a cross-site request cannot forge it. Any well-formed
 * `Authorization: Bearer` header opts out of the double-submit check; the
 * token itself is verified later by `authenticate`.
 */
function hasBearerAuthorization(req: Parameters<RequestHandler>[0]): boolean {
  const header = req.get('authorization');
  return typeof header === 'string' && /^Bearer\s+\S+/i.test(header);
}

function requestOrigin(req: Parameters<RequestHandler>[0]): string | null {
  const origin = req.get('origin');
  if (origin) return origin;

  const referer = req.get('referer');
  if (!referer) return null;

  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
}

/** Strip the API base prefix so exempt paths match with or without it. */
function normalizePath(req: Parameters<RequestHandler>[0], apiBasePath: string): string {
  let path = req.originalUrl.split('?')[0] ?? '';
  const base = apiBasePath.replace(/\/+$/, '');

  if (base) {
    if (path === base) {
      path = '/';
    } else if (path.startsWith(`${base}/`)) {
      path = path.slice(base.length);
    }
  }

  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

/**
 * CSRF defence for state-changing requests.
 *
 * Requires an `Origin`/`Referer` from the configured allowlist and, unless the
 * request carries a bearer token or the endpoint is token-exempt, a
 * double-submit token: the readable `csrf_token` cookie must match the
 * `X-CSRF-Token` header and carry a valid HMAC. Failures are
 * `403 CSRF_INVALID` and the handler never runs.
 *
 * `apiBasePath` is injected so the exemption list stays correct regardless of
 * whether routers are mounted under a prefix (production) or at the root (tests).
 */
export function createCsrfProtection(apiBasePath: string): RequestHandler {
  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) {
      return next();
    }

    const origin = requestOrigin(req);
    if (!origin || !allowedOrigins().includes(origin)) {
      return next(new AppError(403, 'CSRF_INVALID', 'Origen de la solicitud no válido'));
    }

    if (hasBearerAuthorization(req) || TOKEN_EXEMPT_PATHS.has(normalizePath(req, apiBasePath))) {
      return next();
    }

    const cookieToken = req.cookies?.[COOKIE_NAMES.csrf] as string | undefined;
    const headerToken = req.get('x-csrf-token');

    if (
      !cookieToken ||
      !headerToken ||
      headerToken !== cookieToken ||
      !verifyCsrfToken(headerToken, env.CSRF_SECRET)
    ) {
      return next(new AppError(403, 'CSRF_INVALID', 'Token CSRF ausente o no válido'));
    }

    return next();
  };
}
