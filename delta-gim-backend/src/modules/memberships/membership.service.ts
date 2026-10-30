import { Types } from 'mongoose';

import { AppError } from '../../errors/app-error.js';
import { MembershipModel } from '../../models/membership.js';
import { UserModel } from '../../models/user.js';
import {
  toMembershipView,
  type AccessPlanView,
  type GrantMembershipInput,
  type MembershipLike,
  type MembershipView,
} from './membership.schemas.js';

export interface MembershipService {
  /** The plan covering `at`, or `null` when the member is not covered. */
  findActive(tenantId: string, userId: string, at?: Date): Promise<MembershipView | null>;
  /** Whether an exact tenant-scoped period already exists (duplicate guard). */
  hasPeriod(tenantId: string, userId: string, startsAt: Date, endsAt: Date): Promise<boolean>;
  grant(tenantId: string, actorId: string, input: GrantMembershipInput): Promise<MembershipView>;
  /** Tenant-scoped history, newest period first. */
  listForUser(tenantId: string, userId: string): Promise<MembershipView[]>;
  /** Derived profile badge: active, expired, or absent. */
  accessPlanFor(tenantId: string, userId: string, at?: Date): Promise<AccessPlanView>;
}

function memberNotFound(): AppError {
  return new AppError(404, 'MEMBER_NOT_FOUND', 'Miembro no encontrado en este gimnasio');
}

/**
 * Tenant-scoped membership ledger.
 *
 * Every read filters by the tenant derived from the verified token. A plan has
 * no balance to spend: coverage is the `active` status intersected with the
 * period window, evaluated by the caller-supplied instant so bookings and reads
 * agree on what "active" means.
 */
export function createMembershipService(): MembershipService {
  async function activeFor(
    tenantId: Types.ObjectId,
    userId: Types.ObjectId,
    at: Date,
  ): Promise<MembershipLike | null> {
    const membership = await MembershipModel.findOne({
      tenantId,
      userId,
      status: 'active',
      startsAt: { $lte: at },
      endsAt: { $gte: at },
    })
      .sort({ endsAt: -1, _id: -1 })
      .lean();

    return (membership as MembershipLike | null) ?? null;
  }

  return {
    async findActive(tenantId, userId, at = new Date()) {
      const membership = await activeFor(
        new Types.ObjectId(tenantId),
        new Types.ObjectId(userId),
        at,
      );

      return membership ? toMembershipView(membership, at) : null;
    },

    async hasPeriod(tenantId, userId, startsAt, endsAt) {
      const exists = await MembershipModel.exists({
        tenantId: new Types.ObjectId(tenantId),
        userId: new Types.ObjectId(userId),
        startsAt,
        endsAt,
      });

      return exists !== null;
    },

    async grant(tenantId, actorId, input) {
      const tenant = new Types.ObjectId(tenantId);
      const user = new Types.ObjectId(input.userId);
      const now = new Date();
      const startsAt = input.startsAt ?? now;

      const member = await UserModel.exists({ _id: user, tenantId: tenant });
      if (!member) throw memberNotFound();

      if (input.endsAt.getTime() <= startsAt.getTime()) {
        throw new AppError(
          400,
          'MEMBERSHIP_PERIOD_INVALID',
          'La fecha de fin debe ser posterior al inicio',
        );
      }

      const membership = await MembershipModel.create({
        tenantId: tenant,
        userId: user,
        plan: input.plan ?? 'monthly',
        status: 'active',
        startsAt,
        endsAt: input.endsAt,
        grantedBy: Types.ObjectId.isValid(actorId) ? new Types.ObjectId(actorId) : null,
        ...(input.note !== undefined ? { note: input.note } : {}),
      });

      return toMembershipView(membership as MembershipLike, now);
    },

    async listForUser(tenantId, userId) {
      const tenant = new Types.ObjectId(tenantId);
      const user = new Types.ObjectId(userId);

      const member = await UserModel.exists({ _id: user, tenantId: tenant });
      if (!member) throw memberNotFound();

      const memberships = await MembershipModel.find({ tenantId: tenant, userId: user })
        .sort({ createdAt: -1, _id: -1 })
        .lean();

      const now = new Date();
      return memberships.map((membership) => toMembershipView(membership as MembershipLike, now));
    },

    async accessPlanFor(tenantId, userId, at = new Date()) {
      const tenant = new Types.ObjectId(tenantId);
      const user = new Types.ObjectId(userId);

      const active = await activeFor(tenant, user, at);
      if (active) {
        return {
          status: 'active',
          plan: active.plan,
          endsAt: active.endsAt.toISOString(),
        };
      }

      // No plan covers the instant; the newest period still explains the badge
      // as `expired` (a cancelled or elapsed plan) instead of pretending none
      // was ever granted.
      const latest = await MembershipModel.findOne({ tenantId: tenant, userId: user })
        .sort({ endsAt: -1, _id: -1 })
        .lean();

      if (!latest) {
        return { status: 'none', plan: null, endsAt: null };
      }

      return {
        status: 'expired',
        plan: latest.plan,
        endsAt: latest.endsAt.toISOString(),
      };
    },
  };
}
