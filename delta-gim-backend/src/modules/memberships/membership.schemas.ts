import type { Types } from 'mongoose';
import { z } from 'zod';

import { MEMBERSHIP_STATUSES, type MembershipStatus } from '../../models/membership.js';

const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;
const INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

const objectId = z.string().regex(OBJECT_ID_PATTERN, 'debe ser un ObjectId de Mongo');

function isInstant(value: string): boolean {
  return INSTANT_PATTERN.test(value) && !Number.isNaN(Date.parse(value));
}

const isoInstant = z
  .string()
  .refine(isInstant, 'debe ser un instante ISO-8601 con zona horaria explícita')
  .transform((value) => new Date(value));

/** Staff grant or inspect a member's membership periods by the member id. */
export const userMembershipsParams = z.object({ id: objectId });

/**
 * Reception records a membership period. `startsAt` defaults to the current
 * instant in the service; a caller-provided start must precede `endsAt`.
 */
export const grantMembershipBody = z
  .object({
    userId: objectId,
    plan: z.string().trim().min(1).max(50).optional(),
    startsAt: isoInstant.optional(),
    endsAt: isoInstant,
    note: z.string().trim().max(500).optional(),
  })
  .refine((value) => value.startsAt === undefined || value.endsAt > value.startsAt, {
    message: '`endsAt` debe ser posterior a `startsAt`',
    path: ['endsAt'],
  });

export type GrantMembershipBody = z.infer<typeof grantMembershipBody>;

/** Normalized input the service consumes; dates are already parsed. */
export interface GrantMembershipInput {
  userId: string;
  plan?: string;
  startsAt?: Date;
  endsAt: Date;
  note?: string;
}

/** Public membership shape; ids are strings and instants are ISO-8601. */
export interface MembershipView {
  id: string;
  tenantId: string;
  userId: string;
  plan: string;
  status: MembershipStatus;
  startsAt: string;
  endsAt: string;
  grantedBy: string | null;
  note: string | null;
  /** Whether the plan covers the instant the view was built. */
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Persistence shape the mapper reads. */
export interface MembershipLike {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  plan: string;
  status: MembershipStatus;
  startsAt: Date;
  endsAt: Date;
  grantedBy?: Types.ObjectId | null;
  note?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Derived access plan shown on a member profile; never stored. */
export interface AccessPlanView {
  status: 'active' | 'expired' | 'none';
  plan: string | null;
  endsAt: string | null;
}

export function isActiveMembership(membership: MembershipLike, at: Date): boolean {
  return (
    membership.status === 'active' &&
    membership.startsAt.getTime() <= at.getTime() &&
    membership.endsAt.getTime() >= at.getTime()
  );
}

export function toMembershipView(
  membership: MembershipLike,
  at: Date = new Date(),
): MembershipView {
  return {
    id: String(membership._id),
    tenantId: String(membership.tenantId),
    userId: String(membership.userId),
    plan: membership.plan,
    status: membership.status,
    startsAt: membership.startsAt.toISOString(),
    endsAt: membership.endsAt.toISOString(),
    grantedBy: membership.grantedBy ? String(membership.grantedBy) : null,
    note: membership.note ?? null,
    active: isActiveMembership(membership, at),
    createdAt: membership.createdAt.toISOString(),
    updatedAt: membership.updatedAt.toISOString(),
  };
}

export { MEMBERSHIP_STATUSES };
