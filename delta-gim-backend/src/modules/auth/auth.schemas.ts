import type { HydratedDocument } from 'mongoose';
import { z } from 'zod';

import type { Role, UserStatus } from '../../auth/roles.js';
import type { AccessTokenClaims } from '../../auth/tokens.js';
import type { User } from '../../models/user.js';

/**
 * `POST /auth/google` body: the GIS credential (`id_token`) plus an optional
 * signed registration token that grants a role and tenant to a new identity.
 */
export const googleLoginBody = z.object({
  credential: z.string().min(1),
  registrationToken: z.string().min(1).optional(),
});

export type GoogleLoginBody = z.infer<typeof googleLoginBody>;

/**
 * Optional refresh token for `POST /auth/refresh` and `POST /auth/logout`.
 * Cross-origin clients send it in the body; same-origin clients keep using the
 * `dg_refresh` cookie. A missing body defaults to an empty object so cookie
 * requests validate unchanged.
 */
export const refreshTokenBody = z
  .object({
    refreshToken: z.string().min(1).optional(),
  })
  .default({});

export type RefreshTokenBody = z.infer<typeof refreshTokenBody>;

/** `POST /auth/logout` accepts the same optional body as refresh. */
export const logoutBody = refreshTokenBody;

export type LogoutBody = z.infer<typeof logoutBody>;

/** Public shape of the authenticated actor. Never contains tokens. */
export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  roles: Role[];
  tenantId: string | null;
  status: UserStatus;
  memberNumber: number | null;
}

/** Map a stored user to the public actor shape. */
export function toAuthUser(user: HydratedDocument<User>): AuthUser {
  return {
    id: String(user._id),
    email: user.email,
    displayName: user.name,
    avatarUrl: user.avatarUrl ?? null,
    roles: [...user.roles],
    tenantId: user.tenantId ? String(user.tenantId) : null,
    status: user.status,
    memberNumber: user.memberNumber ?? null,
  };
}

/** Map verified access-token claims to the public actor shape. */
export function toAuthUserFromClaims(claims: AccessTokenClaims): AuthUser {
  return {
    id: claims.sub,
    email: claims.email,
    displayName: claims.name,
    avatarUrl: claims.avatarUrl ?? null,
    roles: claims.roles,
    tenantId: claims.tenantId,
    status: claims.status,
    memberNumber: claims.memberNumber ?? null,
  };
}
