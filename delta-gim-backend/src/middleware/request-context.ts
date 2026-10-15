import type { RequestHandler } from 'express';

/**
 * Resolve the request context from transport headers.
 * Extension point only — a missing header yields an empty tenant and is not
 * enforced here.
 */
export interface RequestContext {
  tenantId: string;
  actorId?: string;
  role?: import('./require-role.js').Role;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Tenant/actor/role context; populated later by auth. */
      context: RequestContext;
    }
  }
}

export const requestContext: RequestHandler = (req, _res, next) => {
  const tenantId = req.header('x-tenant-id')?.trim() ?? '';
  req.context = { tenantId };
  return next();
};
