import type { Request, RequestHandler } from 'express';

import { logger } from '../lib/logger.js';

/** Strip the query string and fragment from an unmatched request path. */
function sanitizedPath(originalUrl: string): string {
  const [pathname] = originalUrl.split(/[?#]/, 1);
  return pathname && pathname.length > 0 ? pathname : '/';
}

/**
 * Prefer the matched Express route pattern (`/users/by-qr/:token`) so dynamic
 * values — QR tokens, member ids — never reach the log. Unmatched requests fall
 * back to the pathname with every query value removed.
 */
function requestPath(req: Request): string {
  const route = (req as Request & { route?: { path?: unknown } }).route;
  const pattern = typeof route?.path === 'string' ? route.path : null;

  if (pattern === null) {
    return sanitizedPath(req.originalUrl);
  }

  const joined = `${req.baseUrl ?? ''}${pattern}`;
  return joined.length > 1 ? joined.replace(/\/+$/, '') : joined;
}

/**
 * Log one structured line per completed request. Never logs headers, secrets,
 * QR tokens or search terms: only the route pattern, method, status and
 * duration are recorded.
 */
export const requestLogger: RequestHandler = (req, res, next) => {
  const startedAt = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    logger.info(
      {
        method: req.method,
        route: requestPath(req),
        status: res.statusCode,
        durationMs: Math.round(durationMs * 100) / 100,
      },
      'request completed',
    );
  });

  return next();
};
