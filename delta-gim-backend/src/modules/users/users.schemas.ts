import type { Types } from 'mongoose';
import { z } from 'zod';

import { isRole, type Role, type UserStatus } from '../../auth/roles.js';
import { INVITABLE_ROLES } from '../invitations/invitation.schemas.js';

/** Comma-separated roles (`roles=reception,coach`); unknown values are rejected. */
const roleFilter = z
  .string()
  .optional()
  .transform((value, ctx): Role[] | undefined => {
    if (value === undefined) return undefined;

    const entries = value
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
    if (entries.length === 0) return undefined;

    const invalid = entries.filter((entry) => !isRole(entry));
    if (invalid.length > 0) {
      ctx.addIssue({ code: 'custom', message: `roles desconocidos: ${invalid.join(', ')}` });
      return z.NEVER;
    }

    return [...new Set(entries)] as Role[];
  });

/**
 * Directory query. `limit` bounds every page: default 20, hard cap 50 so a
 * lookup or coach picker can never scan the whole tenant.
 */
export const listUsersQuery = z.object({
  search: z.string().trim().min(1).optional(),
  roles: roleFilter,
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type ListUsersQuery = z.infer<typeof listUsersQuery>;

export const userIdParams = z.object({
  id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'debe ser un ObjectId de Mongo'),
});

/**
 * Admin edit of an existing user. `super_admin` is not part of
 * `INVITABLE_ROLES`, so it can never be granted through this endpoint. `pending`
 * is not settable either: accounts are activated by provisioning or invitations.
 */
export const updateUserBody = z
  .object({
    roles: z
      .array(z.enum(INVITABLE_ROLES))
      .min(1, 'debe incluir al menos un rol')
      .max(INVITABLE_ROLES.length, 'demasiados roles')
      .refine((roles) => new Set(roles).size === roles.length, {
        message: 'no se permiten roles repetidos',
      })
      .optional(),
    status: z.enum(['active', 'disabled']).optional(),
  })
  .refine((value) => value.roles !== undefined || value.status !== undefined, {
    message: 'se requiere roles o estado',
  });

export type UpdateUserBody = z.infer<typeof updateUserBody>;

/** Minimal identity used to enrich rosters; never carries secrets. */
export interface MemberSummary {
  id: string;
  name: string;
  email: string;
}

/** Full directory row returned by `GET /users`. */
export interface UserSummary extends MemberSummary {
  roles: Role[];
  status: UserStatus;
}

export interface MemberLike {
  _id: Types.ObjectId;
  name: string;
  email: string;
}

export interface UserLike extends MemberLike {
  roles: Role[];
  status: UserStatus;
}

export function toMemberSummary(user: MemberLike): MemberSummary {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
  };
}

export function toUserSummary(user: UserLike): UserSummary {
  return {
    ...toMemberSummary(user),
    roles: user.roles,
    status: user.status,
  };
}
