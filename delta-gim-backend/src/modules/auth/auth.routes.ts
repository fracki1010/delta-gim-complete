import { Router, type RequestHandler } from 'express';

import { validate } from '../../middleware/validate.js';
import type { AuthController } from './auth.controller.js';
import { googleLoginBody } from './auth.schemas.js';

/**
 * `/auth` routes. `POST /google`, `POST /refresh`, and `POST /logout` are
 * unauthenticated by design (they create or destroy the session); `GET /me`
 * requires a verified access cookie.
 */
export function createAuthRouter(controller: AuthController, authenticate: RequestHandler): Router {
  const router = Router();

  router.post('/google', validate({ body: googleLoginBody }), controller.login);
  router.post('/refresh', controller.refresh);
  router.post('/logout', controller.logout);
  router.get('/me', authenticate, controller.me);

  return router;
}
