import { Types } from 'mongoose';

import { AppError } from '../../errors/app-error.js';
import { PassModel } from '../../models/pass.js';
import { UserModel } from '../../models/user.js';
import {
  summarizePasses,
  toPassView,
  type GrantPassBody,
  type PassLike,
  type PassSummary,
  type PassView,
} from './passes.schemas.js';

/** A credit successfully taken from a concrete pass. */
export interface ConsumedCredit {
  passId: Types.ObjectId;
  remaining: number;
}

export interface PassService {
  grantPass(tenantId: string, grantedBy: string, input: GrantPassBody): Promise<PassView>;
  listPassesForUser(tenantId: string, userId: string): Promise<PassView[]>;
  listMyPasses(tenantId: string, actorId: string): Promise<PassView[]>;
  summaryForUser(tenantId: string, userId: string): Promise<PassSummary>;
  summaryMine(tenantId: string, actorId: string): Promise<PassSummary>;
  findActivePass(tenantId: string, userId: string, now?: Date): Promise<PassLike | null>;
  consumeCredit(tenantId: string, userId: string, now?: Date): Promise<ConsumedCredit>;
  refundCredit(
    tenantId: string,
    passId: Types.ObjectId,
    userId: Types.ObjectId | string,
  ): Promise<boolean>;
}

function memberNotFound(): AppError {
  return new AppError(404, 'MEMBER_NOT_FOUND', 'Miembro no encontrado en este gimnasio');
}

/**
 * Resolve the most precise reason a consumption failed.
 *
 * The atomic update can lose a race to another consumer, so this is also the
 * fallback when a pass was usable a moment earlier. Expired passes take
 * precedence only when no unexpired pass exists at all.
 */
async function noActivePassError(
  tenantId: Types.ObjectId,
  userId: Types.ObjectId,
  now: Date,
): Promise<AppError> {
  const passes = await PassModel.find({ tenantId, userId }).select('remaining expiresAt').lean();

  if (passes.length === 0) {
    return new AppError(409, 'NO_ACTIVE_PASS', 'No tienes un pase activo para reservar');
  }

  const hasUnexpired = passes.some((pass) => pass.expiresAt.getTime() > now.getTime());
  if (!hasUnexpired) {
    return new AppError(409, 'PASS_EXPIRED', 'Tu pase ha expirado');
  }

  return new AppError(409, 'PASS_EXHAUSTED', 'Tu pase no tiene créditos disponibles');
}

async function listPasses(tenantId: Types.ObjectId, userId: Types.ObjectId): Promise<PassView[]> {
  const now = new Date();
  const passes = await PassModel.find({ tenantId, userId }).sort({ expiresAt: 1, _id: 1 }).lean();

  return passes.map((pass) => toPassView(pass as PassLike, now));
}

async function summarizeFor(
  tenantId: Types.ObjectId,
  userId: Types.ObjectId,
): Promise<PassSummary> {
  const now = new Date();
  const passes = await PassModel.find({ tenantId, userId }).lean();

  return summarizePasses(passes as PassLike[], now);
}

/**
 * Tenant-scoped pass ledger.
 *
 * Every read filters by the tenant derived from the verified token. Credits are
 * consumed and refunded with single-document atomic updates: `remaining` can
 * never go negative nor exceed `granted`, even under concurrent bookings.
 */
export function createPassService(): PassService {
  return {
    async grantPass(tenantId, grantedBy, input) {
      const tenant = new Types.ObjectId(tenantId);
      const user = new Types.ObjectId(input.userId);
      const now = new Date();

      const member = await UserModel.exists({ _id: user, tenantId: tenant });
      if (!member) throw memberNotFound();

      if (input.expiresAt.getTime() <= now.getTime()) {
        throw new AppError(400, 'PASS_EXPIRY_INVALID', 'La fecha de expiración debe ser futura');
      }

      const pass = await PassModel.create({
        tenantId: tenant,
        userId: user,
        remaining: input.credits,
        granted: input.credits,
        type: input.type ?? 'pack',
        expiresAt: input.expiresAt,
        grantedBy: new Types.ObjectId(grantedBy),
      });

      return toPassView(pass, now);
    },

    async listPassesForUser(tenantId, userId) {
      const tenant = new Types.ObjectId(tenantId);
      const user = new Types.ObjectId(userId);

      const member = await UserModel.exists({ _id: user, tenantId: tenant });
      if (!member) throw memberNotFound();

      return listPasses(tenant, user);
    },

    async listMyPasses(tenantId, actorId) {
      return listPasses(new Types.ObjectId(tenantId), new Types.ObjectId(actorId));
    },

    async summaryForUser(tenantId, userId) {
      const tenant = new Types.ObjectId(tenantId);
      const user = new Types.ObjectId(userId);

      const member = await UserModel.exists({ _id: user, tenantId: tenant });
      if (!member) throw memberNotFound();

      return summarizeFor(tenant, user);
    },

    async summaryMine(tenantId, actorId) {
      return summarizeFor(new Types.ObjectId(tenantId), new Types.ObjectId(actorId));
    },

    async findActivePass(tenantId, userId, now = new Date()) {
      const pass = await PassModel.findOne({
        tenantId: new Types.ObjectId(tenantId),
        userId: new Types.ObjectId(userId),
        remaining: { $gt: 0 },
        expiresAt: { $gt: now },
      })
        .sort({ expiresAt: 1, _id: 1 })
        .lean();

      return (pass as PassLike | null) ?? null;
    },

    async consumeCredit(tenantId, userId, now = new Date()) {
      const tenant = new Types.ObjectId(tenantId);
      const user = new Types.ObjectId(userId);

      // Predicate and decrement are one atomic update. The `$expr` guard keeps
      // `remaining` above zero and ignores expired passes, so concurrent
      // bookings cannot overspend a bundle.
      const updated = await PassModel.findOneAndUpdate(
        {
          tenantId: tenant,
          userId: user,
          $expr: {
            $and: [{ $gt: ['$remaining', 0] }, { $gt: ['$expiresAt', now] }],
          },
        },
        { $inc: { remaining: -1 } },
        { sort: { expiresAt: 1, _id: 1 }, returnDocument: 'after' },
      ).lean();

      if (!updated) throw await noActivePassError(tenant, user, now);

      return { passId: updated._id, remaining: updated.remaining };
    },

    async refundCredit(tenantId, passId, userId) {
      const user = typeof userId === 'string' ? new Types.ObjectId(userId) : userId;

      // A refund restores exactly one credit and is capped by the original
      // grant, so retries and races can never mint extra credits.
      const updated = await PassModel.findOneAndUpdate(
        {
          _id: passId,
          tenantId: new Types.ObjectId(tenantId),
          userId: user,
          $expr: { $lt: ['$remaining', '$granted'] },
        },
        { $inc: { remaining: 1 } },
        { returnDocument: 'after' },
      ).lean();

      return updated !== null;
    },
  };
}
