import { Router, type RequestHandler } from 'express';

import { validate } from '../../middleware/validate.js';
import type { AuthController } from './auth.controller.js';
import { googleLoginBody, logoutBody, refreshTokenBody } from './auth.schemas.js';

/** No-op limiter for callers that do not wire one (e.g. isolated route tests). */
const allowAll: RequestHandler = (_req, _res, next) => next();

/**
 * `/auth` routes. `POST /google`, `POST /refresh`, and `POST /logout` are
 * unauthenticated by design (they create or destroy the session); `GET /me`
 * requires a verified access token from the bearer header or cookie.
 *
 * Refresh and logout accept an optional `refreshToken` in the JSON body so a
 * cross-origin SPA can rotate or revoke a session without cookies.
 *
 * `rateLimit` is applied before validation on the three unauthenticated POST
 * routes so malformed bursts are throttled too. `GET /me` is left to the
 * authenticated path.
 */
export function createAuthRouter(
  controller: AuthController,
  authenticate: RequestHandler,
  rateLimit: RequestHandler = allowAll,
): Router {
  const router = Router();

  router.post('/google', rateLimit, validate({ body: googleLoginBody }), controller.login);
  router.post('/refresh', rateLimit, validate({ body: refreshTokenBody }), controller.refresh);
  router.post('/logout', rateLimit, validate({ body: logoutBody }), controller.logout);
  router.get('/me', authenticate, controller.me);

  return router;
}
