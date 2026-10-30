import { DateTime } from 'luxon';
import { Types } from 'mongoose';

import { AppError } from '../../errors/app-error.js';
import { FeePaymentModel } from '../../models/fee-payment.js';
import { UserModel } from '../../models/user.js';
import { INVITABLE_ROLES } from '../invitations/invitation.schemas.js';
import {
  createMembershipService,
  type MembershipService,
} from '../memberships/membership.service.js';
import { ensureQrToken, replaceQrToken } from './qr-token.js';
import {
  toFeePaymentView,
  toUserSummary,
  type FeePaymentLike,
  type FeePaymentView,
  type ListUsersQuery,
  type MembershipPaymentResult,
  type PayMembershipBody,
  type UpdateUserBody,
  type UserDetail,
  type UserPage,
  type UserSummary,
} from './users.schemas.js';

export interface UserServiceDeps {
  membershipService?: MembershipService;
}

export interface UserService {
  list(tenantId: string, query: ListUsersQuery): Promise<UserPage>;
  detail(tenantId: string, userId: string): Promise<UserDetail>;
  update(
    tenantId: string,
    actorId: string | null,
    userId: string,
    input: UpdateUserBody,
  ): Promise<UserSummary>;
  payMembership(
    tenantId: string,
    actorId: string | null,
    userId: string,
    input: PayMembershipBody,
  ): Promise<MembershipPaymentResult>;
  listPayments(tenantId: string, userId: string): Promise<FeePaymentView[]>;
  updateMedical(tenantId: string, userId: string, expiresAt: Date | null): Promise<UserSummary>;
  getMyQr(actorId: string): Promise<string>;
  rotateMyQr(actorId: string): Promise<string>;
  resolveByQr(tenantId: string, token: string): Promise<UserSummary>;
}

const GRANTABLE_ROLES: ReadonlySet<string> = new Set(INVITABLE_ROLES);

/** Newest payments a member-history read returns. */
const MAX_MEMBER_PAYMENTS = 50;

/** Every column the directory summary needs; never selects credentials. */
const USER_SUMMARY_FIELDS =
  'name email avatarUrl roles status memberNumber membershipDueDate membershipPaidAt medicalExpiresAt';

/** Escape user input before building a case-insensitive regex. */
function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Cast a token-derived actor id, hiding non-ObjectId subjects behind a 404. */
function actorObjectId(actorId: string): Types.ObjectId {
  if (!Types.ObjectId.isValid(actorId)) {
    throw new AppError(404, 'USER_NOT_FOUND', 'Usuario no encontrado');
  }
  return new Types.ObjectId(actorId);
}

/**
 * Tenant-scoped user directory.
 *
 * Every query filters by the tenant derived from the verified access token.
 * Only identity fields are selected, so credentials and Google subjects never
 * reach the query result in the first place.
 */
export function createUserService(deps: UserServiceDeps = {}): UserService {
  const membershipService = deps.membershipService ?? createMembershipService();
  return {
    async list(tenantId, query) {
      const filter: Record<string, unknown> = {
        tenantId: new Types.ObjectId(tenantId),
      };

      if (query.roles && query.roles.length > 0) {
        filter.roles = { $in: query.roles };
      }

      if (query.search) {
        const pattern = new RegExp(escapeRegex(query.search), 'i');
        filter.$or = [{ name: pattern }, { email: pattern }];
      }

      const [users, total] = await Promise.all([
        UserModel.find(filter)
          .select(USER_SUMMARY_FIELDS)
          .sort({ name: 1, _id: 1 })
          .skip((query.page - 1) * query.limit)
          .limit(query.limit)
          .lean(),
        UserModel.countDocuments(filter),
      ]);

      return {
        users: users.map((user) => toUserSummary(user)),
        page: query.page,
        limit: query.limit,
        total,
      };
    },

    async detail(tenantId, userId) {
      const user = await UserModel.findOne({
        _id: new Types.ObjectId(userId),
        tenantId: new Types.ObjectId(tenantId),
      })
        .select(USER_SUMMARY_FIELDS)
        .lean();

      // Foreign-tenant ids are indistinguishable from unknown ids.
      if (!user) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Usuario no encontrado');
      }

      const accessPlan = await membershipService.accessPlanFor(tenantId, userId);

      return { ...toUserSummary(user), accessPlan };
    },

    async update(tenantId, actorId, userId, input) {
      const tenant = new Types.ObjectId(tenantId);
      const target = await UserModel.findOne({
        _id: new Types.ObjectId(userId),
        tenantId: tenant,
      })
        .select(USER_SUMMARY_FIELDS)
        .lean();

      // Foreign-tenant ids are indistinguishable from unknown ids so a tenant
      // can never enumerate another tenant's directory.
      if (!target) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Usuario no encontrado');
      }

      if (target.roles.includes('super_admin')) {
        throw new AppError(403, 'USER_PROTECTED', 'No se puede editar a un superadministrador');
      }

      if (actorId && String(target._id) === actorId) {
        throw new AppError(403, 'SELF_EDIT_FORBIDDEN', 'No puedes editar tu propia cuenta');
      }

      const update: Record<string, unknown> = {};

      if (input.roles) {
        const notGrantable = input.roles.filter((role) => !GRANTABLE_ROLES.has(role));
        if (notGrantable.length > 0) {
          throw new AppError(
            403,
            'ROLE_NOT_GRANTABLE',
            'No se puede asignar el rol de superadministrador',
          );
        }
        update.roles = input.roles;
      }

      if (input.status) {
        update.status = input.status;
      }

      const updated = await UserModel.findOneAndUpdate(
        { _id: target._id, tenantId: tenant },
        { $set: update },
        { returnDocument: 'after' },
      )
        .select(USER_SUMMARY_FIELDS)
        .lean();

      if (!updated) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Usuario no encontrado');
      }

      return toUserSummary(updated);
    },

    async payMembership(tenantId, actorId, userId, input) {
      const tenant = new Types.ObjectId(tenantId);
      const target = await UserModel.findOne({
        _id: new Types.ObjectId(userId),
        tenantId: tenant,
      })
        .select(USER_SUMMARY_FIELDS)
        .lean();

      if (!target) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Usuario no encontrado');
      }

      const now = new Date();
      // An active period is extended from its current end; an expired or
      // missing period starts a fresh month from now.
      const current = target.membershipDueDate ?? null;
      const base = current && current.getTime() > now.getTime() ? current : now;
      const dueDate = DateTime.fromJSDate(base, { zone: 'utc' }).plus({ months: 1 }).toJSDate();

      const updated = await UserModel.findOneAndUpdate(
        { _id: target._id, tenantId: tenant },
        { $set: { membershipDueDate: dueDate, membershipPaidAt: now } },
        { returnDocument: 'after' },
      )
        .select(USER_SUMMARY_FIELDS)
        .lean();

      if (!updated) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Usuario no encontrado');
      }

      const user = toUserSummary(updated);

      // Paying the cuota buys access for the paid window, so the ledger grants
      // the matching period. An identical repeat (double submit) is skipped via
      // `hasPeriod`; a lost grant must never fail the already-committed payment.
      if (!(await membershipService.hasPeriod(tenantId, userId, base, dueDate))) {
        try {
          await membershipService.grant(tenantId, actorId ?? '', {
            userId,
            plan: 'Mensual',
            startsAt: base,
            endsAt: dueDate,
            note: 'Cuota',
          });
        } catch {
          // Best-effort: the fee stays recorded and the desk still gets a 200.
        }
      }

      // A bare pay still extends the due date; only an explicit amount creates
      // a ledger row, so existing desk flows keep their response shape.
      if (input.amount === undefined) {
        return { user };
      }

      const payment = await FeePaymentModel.create({
        tenantId: tenant,
        userId: target._id,
        concept: 'cuota',
        amount: input.amount,
        period: DateTime.fromJSDate(dueDate, { zone: 'utc' }).toFormat('yyyy-MM'),
        paidAt: now,
        receivedBy: actorId ? new Types.ObjectId(actorId) : null,
        ...(input.note !== undefined ? { note: input.note } : {}),
      });

      return { user, payment: toFeePaymentView(payment) };
    },

    async listPayments(tenantId, userId) {
      const tenant = new Types.ObjectId(tenantId);
      const user = new Types.ObjectId(userId);

      const member = await UserModel.exists({ _id: user, tenantId: tenant });
      if (!member) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Usuario no encontrado');
      }

      const payments = await FeePaymentModel.find({ tenantId: tenant, userId: user })
        .sort({ paidAt: -1, _id: -1 })
        .limit(MAX_MEMBER_PAYMENTS)
        .lean();

      return payments.map((payment) => toFeePaymentView(payment as FeePaymentLike));
    },

    async updateMedical(tenantId, userId, expiresAt) {
      const updated = await UserModel.findOneAndUpdate(
        { _id: new Types.ObjectId(userId), tenantId: new Types.ObjectId(tenantId) },
        { $set: { medicalExpiresAt: expiresAt } },
        { returnDocument: 'after' },
      )
        .select(USER_SUMMARY_FIELDS)
        .lean();

      // Foreign-tenant ids are indistinguishable from unknown ids.
      if (!updated) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Usuario no encontrado');
      }

      return toUserSummary(updated);
    },

    async getMyQr(actorId) {
      return ensureQrToken(actorObjectId(actorId));
    },

    async rotateMyQr(actorId) {
      return replaceQrToken(actorObjectId(actorId));
    },

    async resolveByQr(tenantId, token) {
      const user = await UserModel.findOne({
        qrToken: token,
        tenantId: new Types.ObjectId(tenantId),
      })
        .select(USER_SUMMARY_FIELDS)
        .lean();

      // Foreign-tenant and unknown tokens are indistinguishable on purpose.
      if (!user) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Usuario no encontrado');
      }

      return toUserSummary(user);
    },
  };
}
