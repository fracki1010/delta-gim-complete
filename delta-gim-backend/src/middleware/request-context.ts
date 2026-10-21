import type { RequestHandler } from 'express';

import type { Role } from '../auth/roles.js';

/**
 * Identity resolved for the current request.
 *
 * Every field starts empty and is populated ONLY by `authenticate` from a
 * verified access token. Transport headers such as `x-tenant-id` are never read.
 */
export interface RequestContext {
  tenantId: string | null;
  actorId: string | null;
  role: Role | null;
  roles: Role[];
  authenticated: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Token-derived tenant/actor/role context. Empty until authenticated. */
      context: RequestContext;
    }
  }
}

/**
 * Seed an unauthenticated context for every request.
 *
 * Header values are deliberately ignored: identity and tenant come from the
 * verified access token only, so a spoofed `x-tenant-id` can never take effect.
 */
export const requestContext: RequestHandler = (req, _res, next) => {
  req.context = {
    tenantId: null,
    actorId: null,
    role: null,
    roles: [],
    authenticated: false,
  };
  return next();
};
