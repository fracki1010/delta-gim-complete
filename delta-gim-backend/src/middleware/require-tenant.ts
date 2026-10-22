import type { RequestHandler } from 'express';

import { AppError } from '../errors/app-error.js';

/**
 * Require a tenant in the token-derived context before tenant-scoped work.
 *
 * Tenant isolation is a data boundary, not a role gate, so `super_admin` does
 * NOT bypass it: an actor without a tenant is `403 TENANT_REQUIRED`.
 */
export const requireTenant: RequestHandler = (req, _res, next) => {
  if (!req.context?.authenticated) {
    return next(new AppError(401, 'AUTH_REQUIRED', 'Se requiere autenticación'));
  }

  if (!req.context.tenantId) {
    return next(new AppError(403, 'TENANT_REQUIRED', 'Se requiere el contexto del gimnasio'));
  }

  return next();
};
