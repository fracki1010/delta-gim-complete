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
import {
  toAuthUserFromClaims,
  type GoogleLoginBody,
  type LogoutBody,
  type RefreshTokenBody,
} from './auth.schemas.js';
import type { AuthService, SessionResult } from './auth.service.js';

export interface AuthController {
  login: RequestHandler;
  refresh: RequestHandler;
  logout: RequestHandler;
  me: RequestHandler;
}

/**
 * Resolve a refresh token from the JSON body first, then the `dg_refresh`
 * cookie. Cross-origin clients have no cookie; same-origin clients send none.
 */
function readRefreshToken(
  body: RefreshTokenBody | LogoutBody | undefined,
  req: Parameters<RequestHandler>[0],
): string | undefined {
  return body?.refreshToken ?? (req.cookies?.[COOKIE_NAMES.refresh] as string | undefined);
}

/**
 * HTTP mapping for the auth module. Tokens are returned in the response body
 * for bearer clients and also set as cookies for the same-origin deployment.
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
      const { credential, registrationToken } = req.body as GoogleLoginBody;
      const userAgent = req.get('user-agent') ?? undefined;
      const session = await service.login({
        credential,
        ...(registrationToken ? { registrationToken } : {}),
        ...(userAgent ? { userAgent } : {}),
      });

      setSessionCookies(res, session);
      res.status(200).json({
        user: session.user,
        accessToken: session.accessToken,
        refreshToken: session.refreshToken,
      });
    },

    refresh: async (req, res) => {
      const rawRefreshToken = readRefreshToken(req.body as RefreshTokenBody, req);

      try {
        const session = await service.refresh(rawRefreshToken, req.get('user-agent') ?? undefined);
        setSessionCookies(res, session);
        res.status(200).json({
          user: session.user,
          accessToken: session.accessToken,
          refreshToken: session.refreshToken,
        });
      } catch (error) {
        // A failed refresh (rotation, reuse, revoked account) ends the session.
        clearSessionCookies(res);
        throw error;
      }
    },

    logout: async (req, res) => {
      const rawRefreshToken = readRefreshToken(req.body as LogoutBody, req);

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
