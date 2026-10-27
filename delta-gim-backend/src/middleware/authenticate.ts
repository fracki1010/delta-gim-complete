import type { RequestHandler } from 'express';

import { COOKIE_NAMES } from '../auth/cookies.js';
import type { AccessTokenClaims, TokenService } from '../auth/tokens.js';
import { AppError } from '../errors/app-error.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Verified access-token claims; set by `authenticate` only. */
      auth?: AccessTokenClaims;
    }
  }
}

/** Extract the token from `Authorization: Bearer <token>`, if present. */
function readBearerToken(req: Parameters<RequestHandler>[0]): string | undefined {
  const header = req.get('authorization');
  if (!header) return undefined;

  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match?.[1]?.trim() || undefined;
}

/**
 * Build the authentication middleware around a token service.
 *
 * The `Authorization: Bearer <accessToken>` header takes precedence so a
 * cross-site SPA can avoid third-party cookies; the `dg_access` cookie remains
 * as the same-origin fallback. Missing tokens are `401 AUTH_REQUIRED`;
 * signature/claim failures map to `401 AUTH_INVALID`; expired tokens map to
 * `401 AUTH_EXPIRED` (all raised by the token service). On success the request
 * context is derived exclusively from the verified claims — never from headers.
 */
export function createAuthenticate(tokens: TokenService): RequestHandler {
  return async (req, _res, next) => {
    const rawToken =
      readBearerToken(req) ?? (req.cookies?.[COOKIE_NAMES.access] as string | undefined);

    if (!rawToken) {
      return next(new AppError(401, 'AUTH_REQUIRED', 'Se requiere autenticación'));
    }

    const claims = await tokens.verifyAccessToken(rawToken);

    req.auth = claims;
    req.context = {
      tenantId: claims.tenantId,
      actorId: claims.sub,
      role: claims.role,
      roles: claims.roles,
      authenticated: true,
    };

    return next();
  };
}
