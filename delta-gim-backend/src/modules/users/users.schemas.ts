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
 * lookup or coach picker can never scan the whole tenant. `page` is 1-based and
 * pairs with `limit` to slice the tenant's filtered directory.
 */
export const listUsersQuery = z.object({
  search: z.string().trim().min(1).optional(),
  roles: roleFilter,
  limit: z.coerce.number().int().min(1).max(50).default(20),
  page: z.coerce.number().int().min(1).default(1),
});

export type ListUsersQuery = z.infer<typeof listUsersQuery>;

export const userIdParams = z.object({
  id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'debe ser un ObjectId de Mongo'),
});

/**
 * QR tokens are 24 random bytes rendered as lowercase hex. Rejecting anything
 * else at the edge keeps malformed scans away from the database.
 */
export const qrTokenParams = z.object({
  token: z.string().regex(/^[0-9a-f]{48}$/, 'debe ser un token QR válido'),
});

export type QrTokenParams = z.infer<typeof qrTokenParams>;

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

/**
 * Reception records the medical certificate expiry. `null` clears it; any other
 * value must parse as an ISO date, otherwise the request is a validation error.
 */
export const updateMedicalBody = z.object({
  expiresAt: z
    .string()
    .refine((value) => !Number.isNaN(Date.parse(value)), 'debe ser una fecha válida')
    .nullable(),
});

export type UpdateMedicalBody = z.infer<typeof updateMedicalBody>;

/** Minimal identity used to enrich rosters; never carries secrets. */
export interface MemberSummary {
  id: string;
  name: string;
  email: string;
}

/** Membership states derived from the paid period, never stored. */
export type MembershipStatus = 'none' | 'active' | 'expired';

/** Medical certificate states derived from its expiry, never stored. */
export type MedicalStatus = 'none' | 'valid' | 'expired';

export interface MembershipState {
  status: MembershipStatus;
  dueDate: string | null;
  paidAt: string | null;
}

export interface MedicalState {
  status: MedicalStatus;
  expiresAt: string | null;
}

/** Full directory row returned by `GET /users` and `GET /users/:id`. */
export interface UserSummary extends MemberSummary {
  /** Profile picture taken from the Google identity; `null` when missing. */
  avatarUrl: string | null;
  roles: Role[];
  status: UserStatus;
  memberNumber: number | null;
  membership: MembershipState;
  medical: MedicalState;
}

/** One directory page: rows plus the slicing metadata the UI needs. */
export interface UserPage {
  users: UserSummary[];
  page: number;
  limit: number;
  total: number;
}

export interface MemberLike {
  _id: Types.ObjectId;
  name: string;
  email: string;
}

export interface UserLike extends MemberLike {
  avatarUrl?: string | null;
  roles: Role[];
  status: UserStatus;
  memberNumber?: number | null;
  membershipDueDate?: Date | null;
  membershipPaidAt?: Date | null;
  medicalExpiresAt?: Date | null;
}

function isoOrNull(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

/** `active` while the paid period has not elapsed; `none` without a due date. */
export function membershipStatusOf(dueDate: Date | null | undefined, now: Date): MembershipStatus {
  if (!dueDate) return 'none';
  return dueDate.getTime() >= now.getTime() ? 'active' : 'expired';
}

/** `valid` while the certificate has not expired; `none` without a date. */
export function medicalStatusOf(expiresAt: Date | null | undefined, now: Date): MedicalStatus {
  if (!expiresAt) return 'none';
  return expiresAt.getTime() >= now.getTime() ? 'valid' : 'expired';
}

export function toMemberSummary(user: MemberLike): MemberSummary {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
  };
}

export function toUserSummary(user: UserLike, now: Date = new Date()): UserSummary {
  return {
    ...toMemberSummary(user),
    avatarUrl: user.avatarUrl ?? null,
    roles: user.roles,
    status: user.status,
    memberNumber: user.memberNumber ?? null,
    membership: {
      status: membershipStatusOf(user.membershipDueDate, now),
      dueDate: isoOrNull(user.membershipDueDate),
      paidAt: isoOrNull(user.membershipPaidAt),
    },
    medical: {
      status: medicalStatusOf(user.medicalExpiresAt, now),
      expiresAt: isoOrNull(user.medicalExpiresAt),
    },
  };
}
