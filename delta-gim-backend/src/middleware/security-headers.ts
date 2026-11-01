import type { Request, RequestHandler } from 'express';

/**
 * Baseline headers applied to every API response.
 *
 * `Cross-Origin-Opener-Policy` is safe here because API replies are JSON, not
 * documents. The SPA document gets its own CSP from Hosting/nginx and keeps the
 * default opener policy so the Google Identity Services popup still works.
 */
const BASE_HEADERS: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

/** True when the request path belongs to a feature router under the API prefix. */
function isApiPath(req: Request, apiBasePath: string): boolean {
  const path = req.path;

  // An empty prefix means every path is API except the two root probes.
  if (!apiBasePath) {
    return path !== '/health' && path !== '/ready';
  }

  return path === apiBasePath || path.startsWith(`${apiBasePath}/`);
}

/**
 * Add the baseline security headers to every response and forbid caching on
 * API responses.
 *
 * API replies can carry per-user data (`/auth/me`, rosters), so marking the
 * whole prefix `no-store` is safer than guessing which routes are
 * authenticated. `apiBasePath` is injected so the rule follows the same mount
 * contract as the routers.
 */
export function createSecurityHeaders(apiBasePath: string): RequestHandler {
  return (req, res, next) => {
    for (const [name, value] of Object.entries(BASE_HEADERS)) {
      res.setHeader(name, value);
    }

    if (isApiPath(req, apiBasePath)) {
      res.setHeader('Cache-Control', 'no-store');
    }

    return next();
  };
}
