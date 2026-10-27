import { Router, type RequestHandler } from 'express';

import { validate } from '../../middleware/validate.js';
import type { AuthController } from './auth.controller.js';
import { googleLoginBody, logoutBody, refreshTokenBody } from './auth.schemas.js';

/**
 * `/auth` routes. `POST /google`, `POST /refresh`, and `POST /logout` are
 * unauthenticated by design (they create or destroy the session); `GET /me`
 * requires a verified access token from the bearer header or cookie.
 *
 * Refresh and logout accept an optional `refreshToken` in the JSON body so a
 * cross-origin SPA can rotate or revoke a session without cookies.
 */
export function createAuthRouter(controller: AuthController, authenticate: RequestHandler): Router {
  const router = Router();

  router.post('/google', validate({ body: googleLoginBody }), controller.login);
  router.post('/refresh', validate({ body: refreshTokenBody }), controller.refresh);
  router.post('/logout', validate({ body: logoutBody }), controller.logout);
  router.get('/me', authenticate, controller.me);

  return router;
}
