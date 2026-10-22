import type { Types } from 'mongoose';
import { z } from 'zod';

import { isRole, type Role, type UserStatus } from '../../auth/roles.js';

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
