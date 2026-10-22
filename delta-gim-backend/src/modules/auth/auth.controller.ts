import type { RequestHandler, Response } from 'express';

import {
  COOKIE_NAMES,
  accessCookieOptions,
  clearCookieOptions,
  csrfCookieOptions,
  refreshCookieOptions,
  type CookieConfig,
} from '../../auth/cookies.js';
import { createCsrfToken } from '../../auth/csrf.js';
import { env } from '../../config/env.js';
import { AppError } from '../../errors/app-error.js';
import { toAuthUserFromClaims, type GoogleLoginBody } from './auth.schemas.js';
import type { AuthService, SessionResult } from './auth.service.js';

export interface AuthController {
  login: RequestHandler;
  refresh: RequestHandler;
  logout: RequestHandler;
  me: RequestHandler;
}

/**
 * HTTP mapping for the auth module. Tokens live only in cookies; the response
 * body carries the public actor shape.
 */
export function createAuthController(service: AuthService, config: CookieConfig): AuthController {
  function setSessionCookies(res: Response, session: SessionResult): void {
    res.cookie(COOKIE_NAMES.access, session.accessToken, accessCookieOptions(config));
    res.cookie(COOKIE_NAMES.refresh, session.refreshToken, refreshCookieOptions(config));
    res.cookie(COOKIE_NAMES.csrf, createCsrfToken(env.CSRF_SECRET), csrfCookieOptions(config));
  }

  function clearSessionCookies(res: Response): void {
    res.clearCookie(COOKIE_NAMES.access, clearCookieOptions(config, true));
    res.clearCookie(COOKIE_NAMES.refresh, clearCookieOptions(config, true));
    res.clearCookie(COOKIE_NAMES.csrf, clearCookieOptions(config, false));
  }

  return {
    login: async (req, res) => {
      const { credential } = req.body as GoogleLoginBody;
      const session = await service.login(credential, req.get('user-agent') ?? undefined);

      setSessionCookies(res, session);
      res.status(200).json({ user: session.user });
    },

    refresh: async (req, res) => {
      const rawRefreshToken = req.cookies?.[COOKIE_NAMES.refresh] as string | undefined;

      try {
        const session = await service.refresh(rawRefreshToken, req.get('user-agent') ?? undefined);
        setSessionCookies(res, session);
        res.status(200).json({ user: session.user });
      } catch (error) {
        // A failed refresh (rotation, reuse, revoked account) ends the session.
        clearSessionCookies(res);
        throw error;
      }
    },

    logout: async (req, res) => {
      const rawRefreshToken = req.cookies?.[COOKIE_NAMES.refresh] as string | undefined;

      try {
        await service.logout(rawRefreshToken);
      } catch {
        // Logout is idempotent: an already-cleared or unreachable session still
        // ends with cleared cookies and a 204 response.
      }

      clearSessionCookies(res);
      res.status(204).end();
    },

    me: (req, res) => {
      const claims = req.auth;

      if (!claims) {
        throw new AppError(401, 'AUTH_REQUIRED', 'Se requiere autenticación');
      }

      res.status(200).json({ user: toAuthUserFromClaims(claims) });
    },
  };
}
