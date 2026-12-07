import { Types } from 'mongoose';

import type { Role } from '../../auth/roles.js';
import { AppError } from '../../errors/app-error.js';
import { revealUser, sealHealthRecord, sealMedicalExpiry } from '../../lib/health-data.js';
import { UserModel } from '../../models/user.js';
import { INVITABLE_ROLES } from '../invitations/invitation.schemas.js';
import { ensureQrToken, replaceQrToken } from './qr-token.js';
import {
  canReadHealthRecord,
  medicalStatusOf,
  toHealthRecordView,
  toHealthSummary,
  toUserDetail,
  toUserSummary,
  type HealthRecordBody,
  type HealthRecordView,
  type HealthSummary,
  type ListUsersQuery,
  type MedicalState,
  type UpdateUserBody,
  type UserDetail,
  type UserPage,
  type UserSummary,
} from './users.schemas.js';

/** The signed-in member's own record; never carries another member's data. */
export interface MyHealth {
  healthRecord: HealthRecordView | null;
  healthSummary: HealthSummary;
  medical: MedicalState;
}

export interface UserService {
  list(tenantId: string, query: ListUsersQuery): Promise<UserPage>;
  detail(tenantId: string, userId: string, actorRoles: readonly Role[]): Promise<UserDetail>;
  update(
    tenantId: string,
    actorId: string | null,
    userId: string,
    input: UpdateUserBody,
  ): Promise<UserSummary>;
  updateMedical(tenantId: string, userId: string, expiresAt: Date | null): Promise<UserSummary>;
  updateHealth(
    tenantId: string,
    actorId: string,
    userId: string,
    input: HealthRecordBody,
  ): Promise<UserDetail>;
  getMyHealth(actorId: string): Promise<MyHealth>;
  getMyQr(actorId: string): Promise<string>;
  rotateMyQr(actorId: string): Promise<string>;
  resolveByQr(tenantId: string, token: string): Promise<UserSummary>;
}

const GRANTABLE_ROLES: ReadonlySet<string> = new Set(INVITABLE_ROLES);

/** Every column the directory summary needs; never selects credentials. */
const USER_SUMMARY_FIELDS = 'name email avatarUrl roles status memberNumber medicalExpiresAt';

/** The detail view additionally carries the optional medical record. */
const USER_DETAIL_FIELDS = `${USER_SUMMARY_FIELDS} healthRecord`;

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
export function createUserService(): UserService {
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
        users: users.map((user) => toUserSummary(revealUser(user))),
        page: query.page,
        limit: query.limit,
        total,
      };
    },

    async detail(tenantId, userId, actorRoles) {
      const user = await UserModel.findOne({
        _id: new Types.ObjectId(userId),
        tenantId: new Types.ObjectId(tenantId),
      })
        .select(USER_DETAIL_FIELDS)
        .lean();

      // Foreign-tenant ids are indistinguishable from unknown ids.
      if (!user) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Usuario no encontrado');
      }

      // Coaches read the directory row and the medical alert, never the record
      // body (conditions, allergies, contacts, notes).
      return toUserDetail(revealUser(user), {
        includeHealthRecord: canReadHealthRecord(actorRoles),
      });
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
        // The retention clock for health data starts at the moment of disabling.
        update.disabledAt = input.status === 'disabled' ? new Date() : null;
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

      return toUserSummary(revealUser(updated));
    },

    async updateMedical(tenantId, userId, expiresAt) {
      const updated = await UserModel.findOneAndUpdate(
        { _id: new Types.ObjectId(userId), tenantId: new Types.ObjectId(tenantId) },
        { $set: { medicalExpiresAt: sealMedicalExpiry(expiresAt) } },
        { returnDocument: 'after' },
      )
        .select(USER_SUMMARY_FIELDS)
        .lean();

      // Foreign-tenant ids are indistinguishable from unknown ids.
      if (!updated) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Usuario no encontrado');
      }

      return toUserSummary(revealUser(updated));
    },

    async updateHealth(tenantId, actorId, userId, input) {
      const updated = await UserModel.findOneAndUpdate(
        { _id: new Types.ObjectId(userId), tenantId: new Types.ObjectId(tenantId) },
        {
          $set: {
            healthRecord: sealHealthRecord({
              ...input,
              declaredBy: new Types.ObjectId(actorId),
              declaredAt: new Date(),
            }),
          },
        },
        { returnDocument: 'after' },
      )
        .select(USER_DETAIL_FIELDS)
        .lean();

      // Foreign-tenant ids are indistinguishable from unknown ids.
      if (!updated) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Usuario no encontrado');
      }

      return toUserDetail(revealUser(updated));
    },

    async getMyHealth(actorId) {
      const raw = await UserModel.findById(actorObjectId(actorId))
        .select('healthRecord medicalExpiresAt')
        .lean();

      if (!raw) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Usuario no encontrado');
      }

      const user = revealUser(raw);

      return {
        healthRecord: user.healthRecord ? toHealthRecordView(user.healthRecord) : null,
        healthSummary: toHealthSummary(user.healthRecord),
        medical: {
          status: medicalStatusOf(user.medicalExpiresAt, new Date()),
          expiresAt: user.medicalExpiresAt ? user.medicalExpiresAt.toISOString() : null,
        },
      };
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

      return toUserSummary(revealUser(user));
    },
  };
}
