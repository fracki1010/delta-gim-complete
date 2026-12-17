import { Types } from 'mongoose';

import type { Role } from '../../auth/roles.js';
import { AppError } from '../../errors/app-error.js';
import { logger } from '../../lib/logger.js';
import { ActivityModel } from '../../models/activity.js';
import { BookingModel } from '../../models/booking.js';
import { FeePaymentModel } from '../../models/fee-payment.js';
import { PassModel, type CreditKind } from '../../models/pass.js';
import { ScheduledSessionModel } from '../../models/scheduled-session.js';
import { UserModel } from '../../models/user.js';
import {
  limitMovements,
  toBookingMovements,
  toGrantMovement,
  type HistoryBookingLike,
  type HistorySessionLike,
} from './pass-history.js';
import { createSettingsService, type SettingsService } from '../settings/settings.service.js';
import type { NotificationService } from '../notifications/notifications.service.js';
import {
  summarizePasses,
  toPassView,
  type CreditMovementView,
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
  grantPass(
    tenantId: string,
    grantedBy: string,
    input: GrantPassBody,
    actorRoles: readonly Role[],
  ): Promise<PassView>;
  listPassesForUser(tenantId: string, userId: string): Promise<PassView[]>;
  listMyPasses(tenantId: string, actorId: string): Promise<PassView[]>;
  summaryForUser(tenantId: string, userId: string): Promise<PassSummary>;
  summaryMine(tenantId: string, actorId: string): Promise<PassSummary>;
  listMyHistory(tenantId: string, actorId: string, limit?: number): Promise<CreditMovementView[]>;
  listHistoryForUser(
    tenantId: string,
    userId: string,
    limit?: number,
  ): Promise<CreditMovementView[]>;
  findActivePass(tenantId: string, userId: string, now?: Date): Promise<PassLike | null>;
  /**
   * Take `cost` credits from the soonest-expiring usable pass. When `kind` is
   * given only that credit family can be spent; legacy passes without a kind
   * are treated as `general`.
   */
  consumeCredit(
    tenantId: string,
    userId: string,
    now?: Date,
    cost?: number,
    kind?: CreditKind,
  ): Promise<ConsumedCredit>;
  /** Give back exactly the credits a booking consumed. */
  refundCredit(
    tenantId: string,
    passId: Types.ObjectId,
    userId: Types.ObjectId | string,
    credits?: number,
  ): Promise<boolean>;
}

function memberNotFound(): AppError {
  return new AppError(404, 'MEMBER_NOT_FOUND', 'Miembro no encontrado en este gimnasio');
}

/** Pass fields needed to explain a failed consumption. */
interface PassSnapshot {
  remaining: number;
  expiresAt: Date;
  creditKind?: CreditKind | null;
}

/**
 * Resolve the most precise reason a consumption failed.
 *
 * The atomic update can lose a race to another consumer, so this is also the
 * fallback when a pass was usable a moment earlier. The four outcomes tell the
 * member something different: no wallet at all, a wholly expired wallet, enough
 * of the right family but not enough credits for this class, or the wrong
 * credit family while another one is still live.
 */
async function noActivePassError(
  tenantId: Types.ObjectId,
  userId: Types.ObjectId,
  now: Date,
  cost: number,
  kind?: CreditKind,
): Promise<AppError> {
  const passes = (await PassModel.find({ tenantId, userId })
    .select('remaining expiresAt creditKind')
    .lean()) as unknown as PassSnapshot[];

  if (passes.length === 0) {
    return new AppError(409, 'NO_ACTIVE_PASS', 'No tienes un pase activo para reservar');
  }

  const isUnexpired = (pass: PassSnapshot) => pass.expiresAt.getTime() > now.getTime();
  const isUsable = (pass: PassSnapshot) => pass.remaining > 0 && isUnexpired(pass);
  // Legacy documents have no `creditKind`; they are part of the general family.
  const kindOf = (pass: PassSnapshot): CreditKind => pass.creditKind ?? 'general';
  const matchesKind = (pass: PassSnapshot) => kind === undefined || kindOf(pass) === kind;

  // Every pass has run out of time, so no family can pay regardless of balance.
  if (!passes.some(isUnexpired)) {
    return new AppError(409, 'PASS_EXPIRED', 'Tu pase ha expirado');
  }

  const family = passes.filter(matchesKind);
  const usableFamily = family.filter(isUsable);

  // The right family still has credits, but no single pass covers the cost.
  if (usableFamily.length > 0) {
    const available = usableFamily.reduce((sum, pass) => sum + pass.remaining, 0);
    return new AppError(
      409,
      'INSUFFICIENT_CREDITS',
      `Necesitás ${formatCredits(cost)} y tenés ${available}`,
    );
  }

  // Nothing usable in the required family, yet another family has a live pass:
  // the member is holding the wrong credit kind for this class.
  if (kind !== undefined && !family.some(isUnexpired)) {
    const otherFamilyLive = passes.some((pass) => !matchesKind(pass) && isUnexpired(pass));
    if (otherFamilyLive) {
      const familyLabel = kind === 'personal' ? 'personales' : 'generales';
      return new AppError(
        409,
        'CREDIT_KIND_UNAVAILABLE',
        `Esta clase se paga con créditos ${familyLabel} y no tenés un pase disponible`,
      );
    }
  }

  // A live pass of the right family exists but is empty, so the balance simply
  // cannot cover the class.
  const available = family.filter(isUnexpired).reduce((sum, pass) => sum + pass.remaining, 0);
  return new AppError(
    409,
    'INSUFFICIENT_CREDITS',
    `Necesitás ${formatCredits(cost)} y tenés ${available}`,
  );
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
 * Build the merged credit timeline for one member.
 *
 * Three streams (grants, booking consumptions, refunds) are read separately and
 * merged in memory. The global top-N of merged streams is always contained in
 * the top-N of each stream, so bounding the two booking reads by `limit` keeps
 * the result exact without scanning the whole history. Sessions and activities
 * are fetched in two batched `$in` reads — never `$lookup`, never per-row.
 */
async function listCreditHistory(
  tenantId: Types.ObjectId,
  userId: Types.ObjectId,
  limit: number,
): Promise<CreditMovementView[]> {
  const passes = await PassModel.find({ tenantId, userId }).lean();
  if (passes.length === 0) return [];

  const grantMovements = passes.map((pass) => toGrantMovement(pass as PassLike));
  const passIds = passes.map((pass) => pass._id);

  const bookingFilter = { tenantId, passId: { $in: passIds } };
  const [consumeBookings, refundBookings] = await Promise.all([
    BookingModel.find(bookingFilter).sort({ bookedAt: -1, _id: -1 }).limit(limit).lean(),
    BookingModel.find({ ...bookingFilter, creditRefundedAt: { $exists: true, $ne: null } })
      .sort({ creditRefundedAt: -1, _id: -1 })
      .limit(limit)
      .lean(),
  ]);

  // A refunded booking is usually in both reads; key by id so it is enriched
  // once and yields its consume plus refund movements.
  const bookings = new Map<string, HistoryBookingLike>();
  for (const booking of [...consumeBookings, ...refundBookings]) {
    bookings.set(String(booking._id), booking as HistoryBookingLike);
  }

  const sessionIds = [...new Set([...bookings.values()].map((b) => String(b.sessionId)))];
  const sessions =
    sessionIds.length > 0
      ? await ScheduledSessionModel.find({
          _id: { $in: sessionIds.map((id) => new Types.ObjectId(id)) },
          tenantId,
        })
          .select('activityId startAt')
          .lean()
      : [];

  const sessionById = new Map<string, HistorySessionLike>();
  for (const session of sessions) {
    sessionById.set(String(session._id), session as HistorySessionLike);
  }

  const activityIds = [...new Set(sessions.map((session) => String(session.activityId)))];
  const activities =
    activityIds.length > 0
      ? await ActivityModel.find({
          _id: { $in: activityIds.map((id) => new Types.ObjectId(id)) },
          tenantId,
        })
          .select('name')
          .lean()
      : [];

  const activityNameById = new Map<string, string>();
  for (const activity of activities) {
    activityNameById.set(String(activity._id), activity.name);
  }

  const bookingMovements = [...bookings.values()].flatMap((booking) => {
    const session = sessionById.get(String(booking.sessionId));
    const activityName = session
      ? (activityNameById.get(String(session.activityId)) ?? null)
      : null;
    return toBookingMovements(booking, session, activityName);
  });

  return limitMovements([...grantMovements, ...bookingMovements], limit);
}

/** Largest timeline the API will return; also the default page size. */
const MAX_HISTORY_MOVEMENTS = 100;

function formatCredits(count: number): string {
  return `${count} ${count === 1 ? 'crédito' : 'créditos'}`;
}

function formatExpiry(instant: Date): string {
  return new Intl.DateTimeFormat('es-AR', { dateStyle: 'long' }).format(instant);
}

export interface PassServiceDeps {
  /**
   * Optional in-app notifier. A grant must succeed even when the notification
   * write fails, so the call site logs and swallows transport errors.
   */
  notificationService?: NotificationService;
  /** Reads the configured packages that non-admin grants must match. */
  settingsService?: SettingsService;
}

const ADMIN_ROLES: readonly Role[] = ['admin', 'super_admin'];
const DAY_MS = 86_400_000;

/** A grant with its amount and expiry fixed, ready for the ledger. */
type ResolvedGrant = Omit<GrantPassBody, 'credits' | 'expiresAt'> & {
  credits: number;
  expiresAt: Date;
};

/** Admin custom grants must state the amount and the expiry explicitly. */
function requireCustomGrant(requested: GrantPassBody): ResolvedGrant {
  if (requested.credits === undefined || requested.expiresAt === undefined) {
    throw new AppError(400, 'PASS_FIELDS_REQUIRED', 'Faltan los créditos o la expiración');
  }
  return { ...requested, credits: requested.credits, expiresAt: requested.expiresAt };
}

/**
 * Non-admin staff may only grant a configured package. Credits, price, family
 * and expiry come from the tenant's settings, never from the request body.
 */
async function resolvePackageGrant(
  tenantId: string,
  requested: GrantPassBody,
  settingsService: SettingsService,
): Promise<ResolvedGrant> {
  if (!requested.packageName) {
    throw new AppError(
      403,
      'PACKAGE_REQUIRED',
      'Solo un administrador puede otorgar créditos personalizados',
    );
  }
  const { creditPackages } = await settingsService.getSettings(tenantId);
  const pkg = creditPackages.find((candidate) => candidate.name === requested.packageName);
  if (!pkg) {
    throw new AppError(400, 'PACKAGE_UNKNOWN', 'El paquete no existe en la configuración');
  }
  return {
    userId: requested.userId,
    credits: pkg.credits,
    expiresAt: new Date(Date.now() + pkg.validityDays * DAY_MS),
    creditKind: pkg.kind,
    price: pkg.price,
    packageName: pkg.name,
    method: requested.method,
  };
}

/**
 * Tenant-scoped pass ledger.
 *
 * Every read filters by the tenant derived from the verified token. Credits are
 * consumed and refunded with single-document atomic updates: `remaining` can
 * never go negative nor exceed `granted`, even under concurrent bookings.
 */
export function createPassService(deps: PassServiceDeps = {}): PassService {
  const { notificationService } = deps;
  const settingsService = deps.settingsService ?? createSettingsService();
  return {
    async grantPass(tenantId, grantedBy, requested, actorRoles) {
      const isAdmin = ADMIN_ROLES.some((role) => actorRoles.includes(role));
      const input = isAdmin
        ? requireCustomGrant(requested)
        : await resolvePackageGrant(tenantId, requested, settingsService);
      const tenant = new Types.ObjectId(tenantId);
      const user = new Types.ObjectId(input.userId);
      const now = new Date();

      const member = await UserModel.exists({ _id: user, tenantId: tenant });
      if (!member) throw memberNotFound();

      if (input.expiresAt.getTime() <= now.getTime()) {
        throw new AppError(400, 'PASS_EXPIRY_INVALID', 'La fecha de expiración debe ser futura');
      }

      const creditKind = input.creditKind ?? 'general';
      const pass = await PassModel.create({
        tenantId: tenant,
        userId: user,
        remaining: input.credits,
        granted: input.credits,
        // The bundle type is derived, never chosen: one credit is a single
        // pass and anything larger is a pack.
        type: input.credits === 1 ? 'single' : 'pack',
        creditKind,
        expiresAt: input.expiresAt,
        grantedBy: new Types.ObjectId(grantedBy),
      });

      // A paid bundle is a credit sale, so it lands in the append-only ledger
      // that feeds the cash register. The credits are already persisted: a
      // failed ledger write must never turn a successful grant into an error.
      // `period` is the current UTC month, matching the register's month window.
      if (input.price !== undefined && input.price > 0) {
        const note = input.packageName ?? 'Paquete de créditos';
        try {
          await FeePaymentModel.create({
            tenantId: tenant,
            userId: user,
            amount: input.price,
            period: now.toISOString().slice(0, 7),
            paidAt: now,
            method: input.method ?? 'cash',
            receivedBy: new Types.ObjectId(grantedBy),
            // A personalized sale is tagged in the ledger so the register shows
            // which credit family the money bought.
            note: creditKind === 'personal' ? `${note} (personal)` : note,
          });
        } catch (error) {
          logger.warn(
            { err: error, passId: String(pass._id), userId: input.userId },
            'Pass grant ledger write failed',
          );
        }
      }

      // Delivery is best-effort: the credits are already persisted, so a failed
      // notification must never turn a successful grant into an error.
      if (notificationService) {
        try {
          await notificationService.create({
            tenantId,
            userId: input.userId,
            type: 'pass_granted',
            title: input.credits === 1 ? 'Se te otorgó un crédito' : 'Se te otorgaron créditos',
            body: `Recepción te otorgó ${formatCredits(input.credits)}. ${
              input.credits === 1 ? 'Vence' : 'Vencen'
            } el ${formatExpiry(pass.expiresAt)}.`,
            data: {
              passId: String(pass._id),
              credits: input.credits,
              expiresAt: pass.expiresAt.toISOString(),
            },
          });
        } catch (error) {
          logger.warn(
            { err: error, passId: String(pass._id), userId: input.userId },
            'Pass grant notification failed',
          );
        }
      }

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

    async listMyHistory(tenantId, actorId, limit = MAX_HISTORY_MOVEMENTS) {
      return listCreditHistory(new Types.ObjectId(tenantId), new Types.ObjectId(actorId), limit);
    },

    async listHistoryForUser(tenantId, userId, limit = MAX_HISTORY_MOVEMENTS) {
      const tenant = new Types.ObjectId(tenantId);
      const user = new Types.ObjectId(userId);

      const member = await UserModel.exists({ _id: user, tenantId: tenant });
      if (!member) throw memberNotFound();

      return listCreditHistory(tenant, user, limit);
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

    async consumeCredit(tenantId, userId, now = new Date(), cost = 1, kind) {
      const tenant = new Types.ObjectId(tenantId);
      const user = new Types.ObjectId(userId);
      // Defensive clamp: callers supply a resolved, validated cost, never `0`
      // or a fraction, so a bad value cannot mint credits or spend half of one.
      const amount = Math.max(1, Math.trunc(cost));

      const filter: Record<string, unknown> = {
        tenantId: tenant,
        userId: user,
        $expr: {
          $and: [{ $gte: ['$remaining', amount] }, { $gt: ['$expiresAt', now] }],
        },
      };
      // Legacy documents have no `creditKind`; they belong to `general`.
      if (kind === 'general') filter.creditKind = { $in: ['general', null] };
      else if (kind) filter.creditKind = kind;

      // Predicate and decrement are one atomic update. The `$expr` guard keeps
      // `remaining` at or above the cost and ignores expired passes, so
      // concurrent bookings cannot overspend a bundle.
      const updated = await PassModel.findOneAndUpdate(
        filter,
        { $inc: { remaining: -amount } },
        {
          sort: { expiresAt: 1, _id: 1 },
          returnDocument: 'after',
        },
      ).lean();

      if (!updated) throw await noActivePassError(tenant, user, now, amount, kind);

      return { passId: updated._id, remaining: updated.remaining };
    },

    async refundCredit(tenantId, passId, userId, credits = 1) {
      const user = typeof userId === 'string' ? new Types.ObjectId(userId) : userId;
      const amount = Math.max(1, Math.trunc(credits));

      // A refund restores exactly the consumed amount and is capped by the
      // original grant, so retries and races can never mint extra credits.
      const updated = await PassModel.findOneAndUpdate(
        {
          _id: passId,
          tenantId: new Types.ObjectId(tenantId),
          userId: user,
          $expr: { $lte: [{ $add: ['$remaining', amount] }, '$granted'] },
        },
        { $inc: { remaining: amount } },
        { returnDocument: 'after' },
      ).lean();

      return updated !== null;
    },
  };
}
