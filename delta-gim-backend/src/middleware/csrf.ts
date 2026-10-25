import type { RequestHandler } from 'express';

import { COOKIE_NAMES } from '../auth/cookies.js';
import { verifyCsrfToken } from '../auth/csrf.js';
import { env } from '../config/env.js';
import { AppError } from '../errors/app-error.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Authentication endpoints that bootstrap or tear down a session cannot carry a
 * pre-existing double-submit token. They still require a same-origin request.
 * Paths are compared AFTER stripping the configured API base prefix.
 */
const TOKEN_EXEMPT_PATHS = new Set(['/auth/google', '/auth/logout']);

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
 * Requires a same-origin `Origin`/`Referer` and, unless the endpoint is
 * token-exempt, a double-submit token: the readable `csrf_token` cookie must
 * match the `X-CSRF-Token` header and carry a valid HMAC. Failures are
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
    if (!origin || origin !== env.CORS_ORIGIN) {
      return next(new AppError(403, 'CSRF_INVALID', 'Origen de la solicitud no válido'));
    }

    if (TOKEN_EXEMPT_PATHS.has(normalizePath(req, apiBasePath))) {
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
