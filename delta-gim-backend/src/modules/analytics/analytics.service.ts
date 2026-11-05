import { Types, type PipelineStage } from 'mongoose';

import { AppError } from '../../errors/app-error.js';
import { BookingModel } from '../../models/booking.js';
import { CashMovementModel } from '../../models/cash-movement.js';
import { FeePaymentModel, type PaymentMethod } from '../../models/fee-payment.js';
import { PassModel } from '../../models/pass.js';
import { ScheduledSessionModel } from '../../models/scheduled-session.js';
import { UserModel } from '../../models/user.js';
import type {
  AnalyticsOverview,
  AnalyticsOverviewQuery,
  BookingMetrics,
  RevenueMetrics,
} from './analytics.schemas.js';

const DAY_MS = 86_400_000;

/** Window used when the caller omits both bounds. */
export const DEFAULT_RANGE_DAYS = 30;

/** Largest window a single overview may aggregate. */
export const MAX_RANGE_DAYS = 366;

/** Sessions whose start instant falls in `[from, to)` and were not cancelled. */
type Range = { readonly from: Date; readonly to: Date };

interface BookingsRow {
  readonly _id: null;
  readonly total?: number;
  readonly cancelled?: number;
  readonly attended?: number;
  readonly noShow?: number;
  readonly bookedSeats?: number;
}

interface BookingMetricsRow extends BookingMetrics {
  readonly bookedSeats: number;
}

interface SeatsRow {
  readonly _id: null;
  readonly totalSeats?: number;
}

interface MembersRow {
  readonly _id: null;
  readonly total?: number;
  readonly active?: number;
  readonly newMembers?: number;
}

interface SalesRow {
  readonly _id: PaymentMethod;
  readonly count: number;
  readonly amount: number;
}

interface MovementsRow {
  readonly _id: null;
  readonly income?: number;
  readonly expense?: number;
}

interface GrantedRow {
  readonly _id: null;
  readonly granted?: number;
}

interface ConsumedRow {
  readonly _id: null;
  readonly consumed?: number;
}

interface TopActivityRow {
  readonly activityId: Types.ObjectId;
  readonly name?: string;
  readonly bookings: number;
}

interface UpcomingRow {
  readonly sessionId: Types.ObjectId;
  readonly activityName?: string;
  readonly startAt: Date;
  readonly bookedCount: number;
  readonly capacity: number;
}

export interface AnalyticsService {
  getOverview(tenantId: string, query: AnalyticsOverviewQuery): Promise<AnalyticsOverview>;
}

/**
 * Resolve the requested window. Missing bounds mean "the last 30 days", and an
 * inverted or oversized window is a client error rather than a silent clamp.
 */
function resolveRange(query: AnalyticsOverviewQuery): Range {
  const to = query.to ?? new Date();
  const from = query.from ?? new Date(to.getTime() - DEFAULT_RANGE_DAYS * DAY_MS);

  if (from.getTime() >= to.getTime()) {
    throw new AppError(400, 'VALIDATION_ERROR', '`from` debe ser anterior a `to`');
  }

  if (to.getTime() - from.getTime() > MAX_RANGE_DAYS * DAY_MS) {
    throw new AppError(
      400,
      'RANGE_TOO_LARGE',
      `La ventana de análisis no puede superar los ${MAX_RANGE_DAYS} días`,
    );
  }

  return { from, to };
}

/** Join bookings to their session and keep only sessions inside the window. */
function bookingsInRangePipeline(tenantId: Types.ObjectId, range: Range): PipelineStage[] {
  return [
    { $match: { tenantId } },
    {
      $lookup: {
        from: 'sessions',
        localField: 'sessionId',
        foreignField: '_id',
        as: 'session',
        pipeline: [{ $match: { tenantId } }],
      },
    },
    { $unwind: '$session' },
    { $match: { 'session.startAt': { $gte: range.from, $lt: range.to } } },
  ];
}

/**
 * Booking status counts plus the seats actually held by non-cancelled sessions.
 * Cancelled sessions still report their booking rows (a cancellation is a real
 * event in the window) but never contribute available seats.
 */
async function loadBookingMetrics(
  tenantId: Types.ObjectId,
  range: Range,
): Promise<BookingMetricsRow> {
  const [row] = await BookingModel.aggregate<BookingsRow>([
    ...bookingsInRangePipeline(tenantId, range),
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        cancelled: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
        attended: { $sum: { $cond: [{ $eq: ['$status', 'attended'] }, 1, 0] } },
        noShow: { $sum: { $cond: [{ $eq: ['$status', 'no_show'] }, 1, 0] } },
        bookedSeats: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $in: ['$status', ['booked', 'attended', 'no_show']] },
                  { $ne: ['$session.status', 'cancelled'] },
                ],
              },
              1,
              0,
            ],
          },
        },
      },
    },
  ]);

  return {
    total: row?.total ?? 0,
    cancelled: row?.cancelled ?? 0,
    attended: row?.attended ?? 0,
    noShow: row?.noShow ?? 0,
    bookedSeats: row?.bookedSeats ?? 0,
  };
}

/** Sum of seats offered by non-cancelled sessions in the window. */
async function loadTotalSeats(tenantId: Types.ObjectId, range: Range): Promise<number> {
  const [row] = await ScheduledSessionModel.aggregate<SeatsRow>([
    {
      $match: {
        tenantId,
        startAt: { $gte: range.from, $lt: range.to },
        status: { $ne: 'cancelled' },
      },
    },
    { $group: { _id: null, totalSeats: { $sum: '$capacity' } } },
  ]);

  return row?.totalSeats ?? 0;
}

/**
 * Tenant member headcount with the newcomers created inside the window. The
 * `total`/`active` figures stay window-independent; only `new` is time-bound.
 */
async function loadMemberMetrics(tenantId: Types.ObjectId, range: Range): Promise<MembersRow> {
  const [row] = await UserModel.aggregate<MembersRow>([
    { $match: { tenantId, roles: 'member' } },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        active: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
        newMembers: {
          $sum: {
            $cond: [
              {
                $and: [{ $gte: ['$createdAt', range.from] }, { $lt: ['$createdAt', range.to] }],
              },
              1,
              0,
            ],
          },
        },
      },
    },
  ]);

  return row ?? { _id: null, total: 0, active: 0, newMembers: 0 };
}

/** Credits handed out by passes created inside the window. */
async function loadGrantedCredits(tenantId: Types.ObjectId, range: Range): Promise<number> {
  const [row] = await PassModel.aggregate<GrantedRow>([
    { $match: { tenantId, createdAt: { $gte: range.from, $lt: range.to } } },
    { $group: { _id: null, granted: { $sum: '$granted' } } },
  ]);

  return row?.granted ?? 0;
}

/**
 * Credits taken by bookings made inside the window. Each booking consumed the
 * amount persisted in `creditsUsed` (legacy rows predate it and always cost
 * one), so summing the field is the real consumption — the row count is not.
 * A cancelled booking refunds its credit, so only live rows count.
 */
async function loadConsumedCredits(tenantId: Types.ObjectId, range: Range): Promise<number> {
  const [row] = await BookingModel.aggregate<ConsumedRow>([
    {
      $match: {
        tenantId,
        passId: { $ne: null },
        status: { $ne: 'cancelled' },
        bookedAt: { $gte: range.from, $lt: range.to },
      },
    },
    { $group: { _id: null, consumed: { $sum: { $ifNull: ['$creditsUsed', 1] } } } },
  ]);

  return row?.consumed ?? 0;
}

/**
 * Money collected inside the window. Sales come from `FeePayment.paidAt` and
 * manual entries from `CashMovement.happenedAt`, each folded in a single
 * `$group` so the whole revenue block costs two aggregations, not N queries.
 */
async function loadRevenueMetrics(tenantId: Types.ObjectId, range: Range): Promise<RevenueMetrics> {
  const [salesRows, movementRows] = await Promise.all([
    FeePaymentModel.aggregate<SalesRow>([
      { $match: { tenantId, paidAt: { $gte: range.from, $lt: range.to } } },
      {
        $group: {
          // Legacy rows predate `method`; a missing channel counts as cash.
          _id: { $ifNull: ['$method', 'cash'] },
          count: { $sum: 1 },
          amount: { $sum: '$amount' },
        },
      },
    ]),
    CashMovementModel.aggregate<MovementsRow>([
      { $match: { tenantId, happenedAt: { $gte: range.from, $lt: range.to } } },
      {
        $group: {
          _id: null,
          income: {
            $sum: { $cond: [{ $eq: ['$kind', 'income'] }, '$amount', 0] },
          },
          expense: {
            $sum: { $cond: [{ $eq: ['$kind', 'expense'] }, '$amount', 0] },
          },
        },
      },
    ]),
  ]);

  const byMethod = { cash: 0, card: 0, transfer: 0 };
  let salesCount = 0;
  let salesAmount = 0;

  for (const row of salesRows) {
    if (row._id === 'cash' || row._id === 'card' || row._id === 'transfer') {
      byMethod[row._id] += row.amount;
    }
    salesCount += row.count;
    salesAmount += row.amount;
  }

  const [movementRow] = movementRows;
  const income = movementRow?.income ?? 0;
  const expense = movementRow?.expense ?? 0;

  return {
    salesCount,
    salesAmount,
    byMethod,
    income,
    expense,
    net: salesAmount + income - expense,
  };
}

/** Top five activities by live bookings on non-cancelled, in-window sessions. */
async function loadTopActivities(
  tenantId: Types.ObjectId,
  range: Range,
): Promise<TopActivityRow[]> {
  return BookingModel.aggregate<TopActivityRow>([
    { $match: { tenantId, status: { $ne: 'cancelled' } } },
    {
      $lookup: {
        from: 'sessions',
        localField: 'sessionId',
        foreignField: '_id',
        as: 'session',
        pipeline: [{ $match: { tenantId } }],
      },
    },
    { $unwind: '$session' },
    {
      $match: {
        'session.startAt': { $gte: range.from, $lt: range.to },
        'session.status': { $ne: 'cancelled' },
      },
    },
    { $group: { _id: '$session.activityId', bookings: { $sum: 1 } } },
    { $sort: { bookings: -1, _id: 1 } },
    { $limit: 5 },
    {
      $lookup: {
        from: 'activities',
        localField: '_id',
        foreignField: '_id',
        as: 'activity',
        pipeline: [{ $match: { tenantId } }],
      },
    },
    { $unwind: { path: '$activity', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        activityId: '$_id',
        bookings: 1,
        name: { $ifNull: ['$activity.name', 'Actividad'] },
      },
    },
  ]);
}

/** Next ten scheduled sessions from now, regardless of the requested window. */
async function loadUpcoming(tenantId: Types.ObjectId, now: Date): Promise<UpcomingRow[]> {
  return ScheduledSessionModel.aggregate<UpcomingRow>([
    { $match: { tenantId, status: 'scheduled', startAt: { $gte: now } } },
    { $sort: { startAt: 1, _id: 1 } },
    { $limit: 10 },
    {
      $lookup: {
        from: 'activities',
        localField: 'activityId',
        foreignField: '_id',
        as: 'activity',
        pipeline: [{ $match: { tenantId } }],
      },
    },
    { $unwind: { path: '$activity', preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        sessionId: '$_id',
        activityName: { $ifNull: ['$activity.name', 'Actividad'] },
        startAt: 1,
        bookedCount: 1,
        capacity: 1,
      },
    },
  ]);
}

function occupancyRate(bookedSeats: number, totalSeats: number): number {
  return totalSeats > 0 ? bookedSeats / totalSeats : 0;
}

function attendanceRate(attended: number, noShow: number): number {
  const marked = attended + noShow;
  return marked > 0 ? attended / marked : 0;
}

/**
 * Tenant-scoped analytics. Every aggregation filters by the tenant resolved from
 * the verified token, reads with `.lean()`-equivalent aggregation stages, and
 * uses `$lookup`/`$group` so a whole overview costs a fixed number of queries.
 */
export function createAnalyticsService(): AnalyticsService {
  return {
    async getOverview(tenantId, query) {
      const tenant = new Types.ObjectId(tenantId);
      const range = resolveRange(query);
      const now = new Date();

      const [bookings, totalSeats, members, granted, consumed, revenue, topRows, upcomingRows] =
        await Promise.all([
          loadBookingMetrics(tenant, range),
          loadTotalSeats(tenant, range),
          loadMemberMetrics(tenant, range),
          loadGrantedCredits(tenant, range),
          loadConsumedCredits(tenant, range),
          loadRevenueMetrics(tenant, range),
          loadTopActivities(tenant, range),
          loadUpcoming(tenant, now),
        ]);

      return {
        range: { from: range.from.toISOString(), to: range.to.toISOString() },
        bookings: {
          total: bookings.total,
          cancelled: bookings.cancelled,
          attended: bookings.attended,
          noShow: bookings.noShow,
        },
        capacity: {
          totalSeats,
          bookedSeats: bookings.bookedSeats,
          occupancyRate: occupancyRate(bookings.bookedSeats, totalSeats),
        },
        attendanceRate: attendanceRate(bookings.attended, bookings.noShow),
        members: {
          active: members.active ?? 0,
          total: members.total ?? 0,
          new: members.newMembers ?? 0,
        },
        credits: { granted, consumed },
        revenue,
        topActivities: topRows.map((row) => ({
          activityId: String(row.activityId),
          name: row.name ?? 'Actividad',
          bookings: row.bookings,
        })),
        upcoming: upcomingRows.map((row) => ({
          sessionId: String(row.sessionId),
          activityName: row.activityName ?? 'Actividad',
          startsAt: row.startAt.toISOString(),
          bookedCount: row.bookedCount,
          capacity: row.capacity,
          occupancyRate: row.capacity > 0 ? row.bookedCount / row.capacity : 0,
        })),
      };
    },
  };
}
