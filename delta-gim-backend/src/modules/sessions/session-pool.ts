import type { Types } from 'mongoose';

import { ScheduledSessionModel } from '../../models/scheduled-session.js';
import { SessionPoolModel } from '../../models/session-pool.js';

/** Structural shape shared by lean pool reads. */
export interface PoolRecord {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  startsAt: Date;
  endsAt: Date;
  capacity: number;
  bookedCount: number;
}

/** A slot identity: sessions sharing the same start and end share one pool. */
export interface PoolWindow {
  startsAt: Date;
  endsAt: Date;
}

interface WindowTotals {
  capacity: number;
  bookedCount: number;
}

/** Stable in-memory key for a slot; Mongo dates are millisecond precision. */
export function windowKey(startsAt: Date, endsAt: Date): string {
  return `${startsAt.getTime()}:${endsAt.getTime()}`;
}

/** An unordered bulk write reports only the losing upserts as duplicates. */
function isBulkDuplicateKeyError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;

  const writeErrors = (error as { writeErrors?: { code?: number }[] }).writeErrors;
  return (
    Array.isArray(writeErrors) &&
    writeErrors.length > 0 &&
    writeErrors.every((writeError) => writeError.code === 11000)
  );
}

function dedupeWindows(windows: readonly PoolWindow[]): PoolWindow[] {
  const seen = new Set<string>();
  const unique: PoolWindow[] = [];

  for (const window of windows) {
    const key = windowKey(window.startsAt, window.endsAt);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(window);
  }

  return unique;
}

/**
 * Sum the nominal capacity of the non-cancelled sessions sharing each window.
 *
 * A grouped aggregation keeps a whole agenda in one round-trip: creating or
 * cancelling a session changes the pool by exactly its own capacity.
 */
async function computeWindowTotals(
  tenantId: Types.ObjectId,
  windows: readonly PoolWindow[],
): Promise<Map<string, WindowTotals>> {
  const totals = new Map<string, WindowTotals>();
  if (windows.length === 0) return totals;

  const rows = await ScheduledSessionModel.aggregate<{
    _id: { startsAt: Date; endsAt: Date };
    capacity: number;
    bookedCount: number;
  }>([
    {
      $match: {
        tenantId,
        status: { $ne: 'cancelled' },
        $or: windows.map((window) => ({ startAt: window.startsAt, endAt: window.endsAt })),
      },
    },
    {
      $group: {
        _id: { startsAt: '$startAt', endsAt: '$endAt' },
        capacity: { $sum: '$capacity' },
        bookedCount: { $sum: '$bookedCount' },
      },
    },
  ]);

  for (const row of rows) {
    totals.set(windowKey(row._id.startsAt, row._id.endsAt), {
      capacity: row.capacity,
      bookedCount: row.bookedCount,
    });
  }

  return totals;
}

/** Planned seats versus already-claimed seats for one slot window. */
export interface PoolWindowState {
  /** Sum of the nominal capacities of the window's non-cancelled sessions. */
  capacity: number;
  /** Authoritative claimed seats: the pool counter when it exists. */
  bookedCount: number;
}

/**
 * Read one window's planned capacity and its claimed seats.
 *
 * The pool counter is authoritative once a pool exists; a lazy, not-yet
 * materialized window falls back to the summed display counters of its member
 * sessions so a capacity edit cannot bypass the floor check.
 */
export async function readWindowState(
  tenantId: Types.ObjectId,
  window: PoolWindow,
): Promise<PoolWindowState> {
  const [totals, pool] = await Promise.all([
    computeWindowTotals(tenantId, [window]),
    SessionPoolModel.findOne({
      tenantId,
      startsAt: window.startsAt,
      endsAt: window.endsAt,
    }).lean<PoolRecord>(),
  ]);

  const total = totals.get(windowKey(window.startsAt, window.endsAt));

  return {
    capacity: total?.capacity ?? 0,
    bookedCount: pool?.bookedCount ?? total?.bookedCount ?? 0,
  };
}

/**
 * Recompute the pool capacity of each window and create the missing pools.
 *
 * Existing pools keep their `bookedCount`: it is the authoritative claim
 * counter. Only the capacity is refreshed, so a capacity edit, creation, or
 * cancellation is reflected without ever granting or stealing seats. A brand
 * new pool starts from the seats already displayed on its member sessions, so
 * lazily materialising it can never oversell pre-existing bookings.
 */
export async function syncPools(
  tenantId: Types.ObjectId,
  windows: readonly PoolWindow[],
): Promise<void> {
  const unique = dedupeWindows(windows);
  if (unique.length === 0) return;

  const totals = await computeWindowTotals(tenantId, unique);

  const operations = unique.map((window) => {
    const total = totals.get(windowKey(window.startsAt, window.endsAt));
    return {
      updateOne: {
        filter: { tenantId, startsAt: window.startsAt, endsAt: window.endsAt },
        update: {
          $set: { capacity: total?.capacity ?? 0 },
          $setOnInsert: { bookedCount: total?.bookedCount ?? 0 },
        },
        upsert: true,
      },
    };
  });

  try {
    await SessionPoolModel.bulkWrite(operations, { ordered: false });
  } catch (error) {
    // Another caller may have inserted the same slot first; its document is
    // already correct, so losing the upsert race is another idempotent no-op.
    if (!isBulkDuplicateKeyError(error)) throw error;
  }
}

/**
 * Ensure one window's pool exists and its capacity is current, returning it.
 *
 * Used on the booking path right before claiming a seat, so a seat can never
 * be judged against a stale capacity.
 */
export async function ensurePool(
  tenantId: Types.ObjectId,
  startsAt: Date,
  endsAt: Date,
): Promise<PoolRecord | null> {
  await syncPools(tenantId, [{ startsAt, endsAt }]);

  return SessionPoolModel.findOne({ tenantId, startsAt, endsAt }).lean<PoolRecord>();
}

/**
 * Resolve pools for a batch of agenda rows.
 *
 * Existing pools are read directly; missing slots are materialised from their
 * member sessions first, so every card shows the shared availability even for
 * data created before pools existed.
 */
export async function resolvePools(
  tenantId: Types.ObjectId,
  windows: readonly PoolWindow[],
): Promise<Map<string, PoolRecord>> {
  const pools = new Map<string, PoolRecord>();
  const unique = dedupeWindows(windows);
  if (unique.length === 0) return pools;

  const existing = await SessionPoolModel.find({
    tenantId,
    $or: unique.map((window) => ({ startsAt: window.startsAt, endsAt: window.endsAt })),
  }).lean<PoolRecord[]>();

  for (const pool of existing) {
    pools.set(windowKey(pool.startsAt, pool.endsAt), pool);
  }

  const missing = unique.filter((window) => !pools.has(windowKey(window.startsAt, window.endsAt)));

  if (missing.length > 0) {
    await syncPools(tenantId, missing);
    const created = await SessionPoolModel.find({
      tenantId,
      $or: missing.map((window) => ({ startsAt: window.startsAt, endsAt: window.endsAt })),
    }).lean<PoolRecord[]>();

    for (const pool of created) {
      pools.set(windowKey(pool.startsAt, pool.endsAt), pool);
    }
  }

  return pools;
}

/**
 * Atomically claim one shared seat.
 *
 * The predicate (`bookedCount < capacity`) and the `$inc` are a single document
 * update, so concurrent bookings across sibling sessions can never push the
 * pool above its total. Returns the updated pool, or `null` when it is full.
 */
export async function claimPoolSeat(
  tenantId: Types.ObjectId,
  startsAt: Date,
  endsAt: Date,
): Promise<PoolRecord | null> {
  return SessionPoolModel.findOneAndUpdate(
    {
      tenantId,
      startsAt,
      endsAt,
      $expr: { $lt: ['$bookedCount', '$capacity'] },
    },
    { $inc: { bookedCount: 1 } },
    { returnDocument: 'after' },
  ).lean<PoolRecord>();
}

/** Release one shared seat, guarded so the counter never goes negative. */
export async function releasePoolSeat(
  tenantId: Types.ObjectId,
  startsAt: Date,
  endsAt: Date,
): Promise<void> {
  await SessionPoolModel.updateOne(
    { tenantId, startsAt, endsAt, bookedCount: { $gt: 0 } },
    { $inc: { bookedCount: -1 } },
  );
}
