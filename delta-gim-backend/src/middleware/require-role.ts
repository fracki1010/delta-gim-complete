import type { RequestHandler } from 'express';

/** Role catalogue for the multi-tenant gym domain. */
export const ROLES = ['member', 'reception', 'coach', 'admin'] as const;

export type Role = (typeof ROLES)[number];

/**
 * Route-level role-requirement contract.
 *
 * Extension point only: it documents the roles a route expects but does NOT
 * enforce them in the scaffold. Enforcement arrives with the auth flow.
 */
export function requireRole(...roles: Role[]): RequestHandler {
  void roles;
  return (_req, _res, next) => next();
}
