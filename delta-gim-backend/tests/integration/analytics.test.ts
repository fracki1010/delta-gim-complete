import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { ActivityModel } from '../../src/models/activity.js';
import { BookingModel } from '../../src/models/booking.js';
import { CashMovementModel } from '../../src/models/cash-movement.js';
import { FeePaymentModel, type PaymentMethod } from '../../src/models/fee-payment.js';
import { PassModel } from '../../src/models/pass.js';
import { ScheduledSessionModel } from '../../src/models/scheduled-session.js';
import { UserModel } from '../../src/models/user.js';
import { clearBookingData, seedUser, TENANT_A, TENANT_B } from '../helpers/booking-fixtures.js';
import { createSession, readHeaders, type TestSession } from '../helpers/session.js';

const app = buildApp({ apiBasePath: '/api' });
const DAY_MS = 86_400_000;

const DISABLED_MEMBER = '64b7f0c2f1a2b3c4d5e6f803';

let mongo: MongoMemoryServer;
let adminA: TestSession;
let memberA: TestSession;
let adminB: TestSession;
let superAdmin: TestSession;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
  await Promise.all([
    ActivityModel.init(),
    ScheduledSessionModel.init(),
    BookingModel.init(),
    PassModel.init(),
    UserModel.init(),
  ]);

  adminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f801',
    email: 'admin@tenant-a.test',
    name: 'Admin A',
    tenantId: TENANT_A,
    roles: ['admin'],
  });
  memberA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f802',
    email: 'member@tenant-a.test',
    name: 'Member A',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  adminB = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f804',
    email: 'admin@tenant-b.test',
    name: 'Admin B',
    tenantId: TENANT_B,
    roles: ['admin'],
  });
  superAdmin = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f806',
    email: 'root@example.test',
    name: 'Root',
    tenantId: TENANT_A,
    roles: ['super_admin'],
  });
});

afterAll(async () => {
  await disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([
    clearBookingData(),
    FeePaymentModel.deleteMany({}),
    CashMovementModel.deleteMany({}),
  ]);
});

function overviewRequest(session: TestSession, query: { from?: string; to?: string } = {}) {
  return request(app).get('/api/analytics/overview').query(query).set(readHeaders(session));
}

async function createActivity(tenantId: string, name: string): Promise<string> {
  const activity = await ActivityModel.create({
    tenantId: new Types.ObjectId(tenantId),
    name,
    category: 'cross',
    durationMinutes: 60,
    defaultCapacity: 10,
  });
  return String(activity._id);
}

interface SessionOptions {
  capacity?: number;
  bookedCount?: number;
  status?: 'scheduled' | 'cancelled';
}

async function createScheduledSession(
  tenantId: string,
  activityId: string,
  startAt: Date,
  options: SessionOptions = {},
): Promise<string> {
  const session = await ScheduledSessionModel.create({
    tenantId: new Types.ObjectId(tenantId),
    activityId: new Types.ObjectId(activityId),
    startAt,
    endAt: new Date(startAt.getTime() + 60 * 60_000),
    timezone: 'America/New_York',
    capacity: options.capacity ?? 10,
    bookedCount: options.bookedCount ?? 0,
    status: options.status ?? 'scheduled',
    source: 'manual',
    ...(options.status === 'cancelled' ? { cancelledAt: new Date() } : {}),
  });
  return String(session._id);
}

interface BookingOptions {
  status?: 'booked' | 'cancelled' | 'attended' | 'no_show';
  bookedAt?: Date;
  passId?: string;
  creditsUsed?: number;
}

async function createBooking(
  tenantId: string,
  sessionId: string,
  userId: string,
  options: BookingOptions = {},
): Promise<string> {
  const booking = await BookingModel.create({
    tenantId: new Types.ObjectId(tenantId),
    sessionId: new Types.ObjectId(sessionId),
    userId: new Types.ObjectId(userId),
    status: options.status ?? 'booked',
    bookedAt: options.bookedAt ?? new Date(),
    passId: options.passId ? new Types.ObjectId(options.passId) : null,
    ...(options.creditsUsed !== undefined ? { creditsUsed: options.creditsUsed } : {}),
  });
  return String(booking._id);
}

async function createPass(
  tenantId: string,
  userId: string,
  granted: number,
  createdAt: Date,
): Promise<string> {
  const pass = await PassModel.create({
    tenantId: new Types.ObjectId(tenantId),
    userId: new Types.ObjectId(userId),
    remaining: granted,
    granted,
    type: 'pack',
    expiresAt: new Date(Date.now() + 60 * DAY_MS),
    grantedBy: new Types.ObjectId(adminA.actor.userId),
    createdAt,
  });
  return String(pass._id);
}

interface Scenario {
  readonly from: Date;
  readonly to: Date;
  readonly crossId: string;
}

/**
 * Canonical tenant-A dataset with tenant-B noise, out-of-window rows and a
 * cancelled session. Dates are relative to the run so the tests stay stable.
 */
async function seedScenario(): Promise<Scenario> {
  const now = new Date();
  const to = new Date(now.getTime() - 60_000);
  const from = new Date(to.getTime() - 30 * DAY_MS);

  await Promise.all([
    seedUser(adminA.actor.userId, {
      tenantId: TENANT_A,
      name: 'Admin A',
      email: 'admin@tenant-a.test',
      roles: ['admin'],
    }),
    seedUser(memberA.actor.userId, {
      tenantId: TENANT_A,
      name: 'Member A',
      email: 'member@tenant-a.test',
      roles: ['member'],
    }),
    seedUser(DISABLED_MEMBER, {
      tenantId: TENANT_A,
      name: 'Disabled Member',
      email: 'disabled@tenant-a.test',
      roles: ['member'],
      status: 'disabled',
    }),
    seedUser(adminB.actor.userId, {
      tenantId: TENANT_B,
      name: 'Member B',
      email: 'member@tenant-b.test',
      roles: ['member'],
    }),
  ]);

  const crossId = await createActivity(TENANT_A, 'CrossFit');
  const yogaId = await createActivity(TENANT_A, 'Yoga');
  const spinningId = await createActivity(TENANT_B, 'Spinning');

  const first = await createScheduledSession(
    TENANT_A,
    crossId,
    new Date(to.getTime() - 10 * DAY_MS),
    {
      capacity: 10,
    },
  );
  const second = await createScheduledSession(
    TENANT_A,
    yogaId,
    new Date(to.getTime() - 5 * DAY_MS),
    {
      capacity: 20,
    },
  );
  const cancelled = await createScheduledSession(
    TENANT_A,
    crossId,
    new Date(to.getTime() - 1 * DAY_MS),
    { capacity: 30, status: 'cancelled' },
  );
  // Out of window: one day before `from` and exactly at `to` (exclusive upper bound).
  const beforeWindow = await createScheduledSession(
    TENANT_A,
    crossId,
    new Date(from.getTime() - 1 * DAY_MS),
    { capacity: 50 },
  );
  const atUpperBound = await createScheduledSession(TENANT_A, crossId, to, { capacity: 100 });

  const tenantBSession = await createScheduledSession(
    TENANT_B,
    spinningId,
    new Date(to.getTime() - 3 * DAY_MS),
    { capacity: 99 },
  );

  const passInRange = await createPass(
    TENANT_A,
    memberA.actor.userId,
    4,
    new Date(from.getTime() + 1 * DAY_MS),
  );
  await createPass(TENANT_A, memberA.actor.userId, 6, new Date(from.getTime() - 2 * DAY_MS));
  await createPass(TENANT_B, adminB.actor.userId, 100, new Date(from.getTime() + 1 * DAY_MS));

  await createBooking(TENANT_A, first, memberA.actor.userId, {
    status: 'attended',
    bookedAt: new Date(from.getTime() + 1 * DAY_MS),
    passId: passInRange,
  });
  await createBooking(TENANT_A, first, '64b7f0c2f1a2b3c4d5e6f821', {
    status: 'booked',
    bookedAt: new Date(from.getTime() + 2 * DAY_MS),
  });
  await createBooking(TENANT_A, first, '64b7f0c2f1a2b3c4d5e6f822', {
    status: 'no_show',
    bookedAt: new Date(from.getTime() + 3 * DAY_MS),
  });
  await createBooking(TENANT_A, first, '64b7f0c2f1a2b3c4d5e6f823', {
    status: 'cancelled',
    bookedAt: new Date(from.getTime() + 4 * DAY_MS),
  });
  await createBooking(TENANT_A, second, '64b7f0c2f1a2b3c4d5e6f824', {
    status: 'booked',
    bookedAt: new Date(from.getTime() + 5 * DAY_MS),
    passId: passInRange,
  });
  await createBooking(TENANT_A, cancelled, '64b7f0c2f1a2b3c4d5e6f825', {
    status: 'booked',
    bookedAt: new Date(from.getTime() + 6 * DAY_MS),
  });
  await createBooking(TENANT_A, beforeWindow, '64b7f0c2f1a2b3c4d5e6f826', { status: 'booked' });
  await createBooking(TENANT_A, atUpperBound, '64b7f0c2f1a2b3c4d5e6f827', { status: 'booked' });
  await createBooking(TENANT_B, tenantBSession, adminB.actor.userId, {
    status: 'booked',
    bookedAt: new Date(from.getTime() + 2 * DAY_MS),
  });

  // Upcoming is independent of the requested window.
  await createScheduledSession(TENANT_A, yogaId, new Date(now.getTime() + 60 * 60_000), {
    capacity: 10,
  });
  await createScheduledSession(TENANT_A, crossId, new Date(now.getTime() + 2 * 60 * 60_000), {
    capacity: 8,
    bookedCount: 4,
  });
  await createScheduledSession(TENANT_A, crossId, new Date(now.getTime() + 30 * 60_000), {
    capacity: 6,
    status: 'cancelled',
  });
  await createScheduledSession(TENANT_B, spinningId, new Date(now.getTime() + 60 * 60_000), {
    capacity: 5,
  });

  return { from, to, crossId };
}

describe('GET /api/analytics/overview', () => {
  it('aggregates bookings, occupancy, attendance, members and credits', async () => {
    const { from, to, crossId } = await seedScenario();

    const response = await overviewRequest(adminA, {
      from: from.toISOString(),
      to: to.toISOString(),
    });

    expect(response.status).toBe(200);
    expect(response.body.range).toEqual({ from: from.toISOString(), to: to.toISOString() });
    expect(response.body.bookings).toEqual({
      total: 6,
      cancelled: 1,
      attended: 1,
      noShow: 1,
    });
    expect(response.body.capacity).toEqual({
      totalSeats: 30,
      bookedSeats: 4,
      occupancyRate: expect.any(Number),
    });
    expect(response.body.capacity.occupancyRate).toBeCloseTo(4 / 30);
    expect(response.body.attendanceRate).toBeCloseTo(0.5);
    expect(response.body.members).toEqual({ active: 1, total: 2, new: 0 });
    expect(response.body.credits).toEqual({ granted: 4, consumed: 2 });
    expect(response.body.topActivities).toHaveLength(2);
    expect(response.body.topActivities[0]).toMatchObject({
      activityId: crossId,
      name: 'CrossFit',
      bookings: 3,
    });
    expect(response.body.topActivities[1]).toMatchObject({ name: 'Yoga', bookings: 1 });
  });

  it('sums creditsUsed per booking instead of counting bookings', async () => {
    const now = new Date();
    const activityId = await createActivity(TENANT_A, 'Pilates');
    const sessionId = await createScheduledSession(
      TENANT_A,
      activityId,
      new Date(now.getTime() - DAY_MS),
      { capacity: 10 },
    );
    const passId = '64b7f0c2f1a2b3c4d5e6f901';

    await createBooking(TENANT_A, sessionId, '64b7f0c2f1a2b3c4d5e6f831', {
      status: 'booked',
      passId,
      creditsUsed: 3,
    });
    await createBooking(TENANT_A, sessionId, '64b7f0c2f1a2b3c4d5e6f832', {
      status: 'attended',
      passId,
      // Legacy row: no persisted amount, so it counts as one credit.
    });
    await createBooking(TENANT_A, sessionId, '64b7f0c2f1a2b3c4d5e6f833', {
      status: 'cancelled',
      passId,
      creditsUsed: 5,
    });
    await createBooking(TENANT_A, sessionId, '64b7f0c2f1a2b3c4d5e6f834', {
      status: 'booked',
      creditsUsed: 7,
    });

    const response = await overviewRequest(adminA);

    expect(response.status).toBe(200);
    expect(response.body.credits.consumed).toBe(4);
  });

  it('summarizes revenue and counts new members in the window', async () => {
    const now = new Date();
    const from = new Date(now.getTime() - DAY_MS);
    const to = new Date(now.getTime() + DAY_MS);
    const inWindow = new Date(now.getTime() - 3_600_000);
    const outOfWindow = new Date(from.getTime() - DAY_MS);

    const memberIn = '64b7f0c2f1a2b3c4d5e6fa01';
    const memberOld = '64b7f0c2f1a2b3c4d5e6fa02';
    const memberB = '64b7f0c2f1a2b3c4d5e6fa03';

    await Promise.all([
      seedUser(memberIn, {
        tenantId: TENANT_A,
        name: 'New Member',
        email: 'new@tenant-a.test',
        roles: ['member'],
      }),
      seedUser(memberOld, {
        tenantId: TENANT_A,
        name: 'Old Member',
        email: 'old@tenant-a.test',
        roles: ['member'],
      }),
      seedUser(memberB, {
        tenantId: TENANT_B,
        name: 'Member B',
        email: 'member-b@tenant-b.test',
        roles: ['member'],
      }),
    ]);

    // Move the second member before the window so only one counts as new.
    // Raw collection write because Mongoose timestamps would reset `createdAt`.
    await UserModel.collection.updateOne(
      { _id: new Types.ObjectId(memberOld) },
      { $set: { createdAt: outOfWindow } },
    );

    const sales: {
      tenantId: string;
      userId: string;
      amount: number;
      paidAt: Date;
      method: PaymentMethod;
    }[] = [
      { tenantId: TENANT_A, userId: memberIn, amount: 1000, paidAt: inWindow, method: 'cash' },
      { tenantId: TENANT_A, userId: memberIn, amount: 500, paidAt: inWindow, method: 'card' },
      { tenantId: TENANT_A, userId: memberIn, amount: 250, paidAt: inWindow, method: 'transfer' },
      { tenantId: TENANT_A, userId: memberIn, amount: 999, paidAt: outOfWindow, method: 'cash' },
      { tenantId: TENANT_B, userId: memberB, amount: 700, paidAt: inWindow, method: 'cash' },
    ];

    await FeePaymentModel.create(
      sales.map((sale) => ({
        tenantId: new Types.ObjectId(sale.tenantId),
        userId: new Types.ObjectId(sale.userId),
        amount: sale.amount,
        method: sale.method,
        paidAt: sale.paidAt,
        period: '2026-01',
      })),
    );

    await CashMovementModel.create([
      {
        tenantId: new Types.ObjectId(TENANT_A),
        kind: 'income',
        amount: 200,
        concept: 'Propina',
        happenedAt: inWindow,
      },
      {
        tenantId: new Types.ObjectId(TENANT_A),
        kind: 'expense',
        amount: 50,
        concept: 'Insumos',
        happenedAt: inWindow,
      },
      {
        tenantId: new Types.ObjectId(TENANT_A),
        kind: 'income',
        amount: 111,
        concept: 'Fuera de ventana',
        happenedAt: outOfWindow,
      },
      {
        tenantId: new Types.ObjectId(TENANT_B),
        kind: 'income',
        amount: 900,
        concept: 'Otra sede',
        happenedAt: inWindow,
      },
    ]);

    const response = await overviewRequest(adminA, {
      from: from.toISOString(),
      to: to.toISOString(),
    });

    expect(response.status).toBe(200);
    expect(response.body.revenue).toEqual({
      salesCount: 3,
      salesAmount: 1750,
      byMethod: { cash: 1000, card: 500, transfer: 250 },
      income: 200,
      expense: 50,
      net: 1900,
    });
    expect(response.body.members).toEqual({ active: 2, total: 2, new: 1 });
  });

  it('returns the next scheduled sessions with their occupancy', async () => {
    await seedScenario();

    const response = await overviewRequest(adminA);

    expect(response.status).toBe(200);
    expect(response.body.upcoming).toHaveLength(2);
    expect(response.body.upcoming[0]).toMatchObject({
      activityName: 'Yoga',
      bookedCount: 0,
      capacity: 10,
      occupancyRate: 0,
    });
    expect(response.body.upcoming[1]).toMatchObject({
      activityName: 'CrossFit',
      bookedCount: 4,
      capacity: 8,
      occupancyRate: 0.5,
    });
    expect(response.body.upcoming[0].startsAt).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    );
  });

  it('returns zeros without dividing by zero when nothing matches', async () => {
    const response = await overviewRequest(adminA, {
      from: '2020-01-01T00:00:00.000Z',
      to: '2020-02-01T00:00:00.000Z',
    });

    expect(response.status).toBe(200);
    expect(response.body.bookings).toEqual({
      total: 0,
      cancelled: 0,
      attended: 0,
      noShow: 0,
    });
    expect(response.body.capacity).toEqual({ totalSeats: 0, bookedSeats: 0, occupancyRate: 0 });
    expect(response.body.attendanceRate).toBe(0);
    expect(response.body.members).toEqual({ active: 0, total: 0, new: 0 });
    expect(response.body.credits).toEqual({ granted: 0, consumed: 0 });
    expect(response.body.revenue).toEqual({
      salesCount: 0,
      salesAmount: 0,
      byMethod: { cash: 0, card: 0, transfer: 0 },
      income: 0,
      expense: 0,
      net: 0,
    });
    expect(response.body.topActivities).toEqual([]);
    expect(response.body.upcoming).toEqual([]);
  });

  it('defaults to the last 30 days when no bounds are supplied', async () => {
    const response = await overviewRequest(adminA);

    expect(response.status).toBe(200);
    const span = Date.parse(response.body.range.to) - Date.parse(response.body.range.from);
    expect(span).toBe(30 * DAY_MS);
  });

  it('forbids members and allows admins', async () => {
    await seedScenario();

    const forbidden = await overviewRequest(memberA);
    const allowed = await overviewRequest(adminA);

    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');
    expect(allowed.status).toBe(200);
  });

  it('lets a super_admin through the admin gate', async () => {
    await seedScenario();

    const response = await overviewRequest(superAdmin);

    expect(response.status).toBe(200);
  });

  it('isolates tenants in both directions', async () => {
    const { from, to } = await seedScenario();

    const tenantB = await overviewRequest(adminB, {
      from: from.toISOString(),
      to: to.toISOString(),
    });

    expect(tenantB.status).toBe(200);
    expect(tenantB.body.bookings.total).toBe(1);
    expect(tenantB.body.capacity.totalSeats).toBe(99);
    expect(tenantB.body.capacity.bookedSeats).toBe(1);
    expect(tenantB.body.members).toEqual({ active: 1, total: 1, new: 0 });
    expect(tenantB.body.credits).toEqual({ granted: 100, consumed: 0 });
    expect(tenantB.body.revenue).toEqual({
      salesCount: 0,
      salesAmount: 0,
      byMethod: { cash: 0, card: 0, transfer: 0 },
      income: 0,
      expense: 0,
      net: 0,
    });
    expect(tenantB.body.topActivities).toEqual([
      { activityId: expect.any(String), name: 'Spinning', bookings: 1 },
    ]);
    expect(tenantB.body.upcoming).toHaveLength(1);

    const tenantA = await overviewRequest(adminA, {
      from: from.toISOString(),
      to: to.toISOString(),
    });
    expect(tenantA.body.topActivities.map((activity: { name: string }) => activity.name)).toEqual([
      'CrossFit',
      'Yoga',
    ]);
    expect(tenantA.body.upcoming).toHaveLength(2);
  });

  it('rejects inverted, oversized and malformed ranges', async () => {
    const inverted = await overviewRequest(adminA, {
      from: '2026-02-01T00:00:00.000Z',
      to: '2026-01-01T00:00:00.000Z',
    });
    expect(inverted.status).toBe(400);
    expect(inverted.body.error.code).toBe('VALIDATION_ERROR');

    const oversized = await overviewRequest(adminA, {
      from: '2020-01-01T00:00:00.000Z',
      to: '2022-01-01T00:00:00.000Z',
    });
    expect(oversized.status).toBe(400);
    expect(oversized.body.error.code).toBe('RANGE_TOO_LARGE');

    const malformed = await overviewRequest(adminA, { from: 'not-a-date' });
    expect(malformed.status).toBe(400);
    expect(malformed.body.error.code).toBe('VALIDATION_ERROR');
  });
});
