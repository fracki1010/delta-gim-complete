import type { RequestHandler } from 'express';

import { ROLES, type Role } from '../auth/roles.js';
import { AppError } from '../errors/app-error.js';

export { ROLES };
export type { Role };

/**
 * Enforce a route's role requirement against the token-derived context.
 *
 * - unauthenticated requests get `401 AUTH_REQUIRED`;
 * - `super_admin` satisfies any tenant role gate;
 * - otherwise the actor must hold at least one of the required roles, else
 *   `403 FORBIDDEN`.
 *
 * Call `authenticate` first; this middleware never reads headers or cookies.
 */
export function requireRole(...required: Role[]): RequestHandler {
  return (req, _res, next) => {
    const context = req.context;

    if (!context?.authenticated) {
      return next(new AppError(401, 'AUTH_REQUIRED', 'Se requiere autenticación'));
    }

    if (context.roles.includes('super_admin')) {
      return next();
    }

    const allowed = required.length > 0 && required.some((role) => context.roles.includes(role));

    if (!allowed) {
      return next(new AppError(403, 'FORBIDDEN', 'Permisos insuficientes'));
    }

    return next();
  };
}
