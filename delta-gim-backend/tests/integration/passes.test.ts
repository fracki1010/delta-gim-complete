import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { ActivityModel } from '../../src/models/activity.js';
import { BookingModel } from '../../src/models/booking.js';
import { FeePaymentModel } from '../../src/models/fee-payment.js';
import { TenantSettingsModel } from '../../src/models/tenant-settings.js';
import { PassModel } from '../../src/models/pass.js';
import { ScheduledSessionModel } from '../../src/models/scheduled-session.js';
import { UserModel } from '../../src/models/user.js';
import { createSession, readHeaders, writeHeaders, type TestSession } from '../helpers/session.js';
import {
  clearBookingData,
  futureDate,
  pastDate,
  seedActivity,
  seedPass,
  seedSession,
  seedUser,
  TENANT_A,
  TENANT_B,
} from '../helpers/booking-fixtures.js';

const app = buildApp({ apiBasePath: '/api' });

let mongo: MongoMemoryServer;
let memberA1: TestSession;
let memberA2: TestSession;
let receptionA: TestSession;
let adminA: TestSession;
let coachA: TestSession;
let memberB: TestSession;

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

  memberA1 = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f811',
    email: 'member1@tenant-a.test',
    name: 'Member One',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  memberA2 = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f812',
    email: 'member2@tenant-a.test',
    name: 'Member Two',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  receptionA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f813',
    email: 'reception@tenant-a.test',
    name: 'Reception A',
    tenantId: TENANT_A,
    roles: ['reception'],
  });
  adminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f814',
    email: 'admin@tenant-a.test',
    name: 'Admin A',
    tenantId: TENANT_A,
    roles: ['admin'],
  });
  coachA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f815',
    email: 'coach@tenant-a.test',
    name: 'Coach A',
    tenantId: TENANT_A,
    roles: ['coach'],
  });
  memberB = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f821',
    email: 'member@tenant-b.test',
    name: 'Member B',
    tenantId: TENANT_B,
    roles: ['member'],
  });
});

afterAll(async () => {
  await disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await clearBookingData();
  await FeePaymentModel.deleteMany({});
  await Promise.all([
    seedUser(memberA1.actor.userId, {
      tenantId: TENANT_A,
      name: 'Member One',
      email: 'member1@tenant-a.test',
    }),
    seedUser(memberA2.actor.userId, {
      tenantId: TENANT_A,
      name: 'Member Two',
      email: 'member2@tenant-a.test',
    }),
    seedUser(memberB.actor.userId, {
      tenantId: TENANT_B,
      name: 'Member B',
      email: 'member@tenant-b.test',
    }),
  ]);
});

const PACK_8 = {
  name: '8 clases',
  credits: 8,
  price: 32000,
  validityDays: 30,
  kind: 'general' as const,
};

function grantRequest(session: TestSession, body: Record<string, unknown>) {
  return request(app).post('/api/passes').set(writeHeaders(session)).send(body);
}

function listMine(session: TestSession) {
  return request(app).get('/api/passes/me').set(readHeaders(session));
}

function listForUser(session: TestSession, userId: string) {
  return request(app).get(`/api/passes/user/${userId}`).set(readHeaders(session));
}

function bookRequest(session: TestSession, sessionId: string) {
  return request(app).post(`/api/sessions/${sessionId}/bookings`).set(writeHeaders(session));
}

function cancelRequest(session: TestSession, bookingId: string) {
  return request(app).delete(`/api/bookings/${bookingId}`).set(writeHeaders(session));
}

describe('POST /api/passes', () => {
  it('lets reception grant a configured package, scoped to the token tenant', async () => {
    await TenantSettingsModel.updateOne(
      { tenantId: TENANT_A },
      { $set: { creditPackages: [PACK_8] } },
      { upsert: true },
    );
    const response = await grantRequest(receptionA, {
      userId: memberA1.actor.userId,
      packageName: PACK_8.name,
    });

    expect(response.status).toBe(201);
    expect(response.body.pass).toMatchObject({
      tenantId: TENANT_A,
      userId: memberA1.actor.userId,
      remaining: 8,
      granted: 8,
      type: 'pack',
      grantedBy: receptionA.actor.userId,
      active: true,
    });
  });

  it('ignores the credits, price and expiry sent by reception and uses the package', async () => {
    await TenantSettingsModel.updateOne(
      { tenantId: TENANT_A },
      { $set: { creditPackages: [PACK_8] } },
      { upsert: true },
    );
    const response = await grantRequest(receptionA, {
      userId: memberA1.actor.userId,
      packageName: PACK_8.name,
      credits: 1000,
      price: 1,
      expiresAt: futureDate(3650).toISOString(),
    });

    expect(response.status).toBe(201);
    expect(response.body.pass.granted).toBe(8);
    const sale = await FeePaymentModel.findOne({
      tenantId: TENANT_A,
      userId: memberA1.actor.userId,
    }).lean();
    expect(sale?.amount).toBe(PACK_8.price);
  });

  it('refuses a custom grant from reception', async () => {
    const response = await grantRequest(receptionA, {
      userId: memberA1.actor.userId,
      credits: 10,
      expiresAt: futureDate(30).toISOString(),
    });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('PACKAGE_REQUIRED');
  });

  it('refuses a package name that is not configured', async () => {
    await TenantSettingsModel.updateOne(
      { tenantId: TENANT_A },
      { $set: { creditPackages: [PACK_8] } },
      { upsert: true },
    );
    const response = await grantRequest(receptionA, {
      userId: memberA1.actor.userId,
      packageName: 'Inventado',
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('PACKAGE_UNKNOWN');
  });

  it('lets an admin grant a custom amount, unchanged', async () => {
    const response = await grantRequest(adminA, {
      userId: memberA1.actor.userId,
      credits: 10,
      expiresAt: futureDate(30).toISOString(),
    });

    expect(response.status).toBe(201);
    expect(response.body.pass.granted).toBe(10);
  });

  it('derives a pack for a multi-credit grant', async () => {
    const response = await grantRequest(adminA, {
      userId: memberA1.actor.userId,
      credits: 3,
      expiresAt: futureDate(10).toISOString(),
    });

    expect(response.status).toBe(201);
    expect(response.body.pass.type).toBe('pack');
  });

  it('derives a single pass for a one-credit grant', async () => {
    const response = await grantRequest(adminA, {
      userId: memberA1.actor.userId,
      credits: 1,
      expiresAt: futureDate(10).toISOString(),
    });

    expect(response.status).toBe(201);
    expect(response.body.pass).toMatchObject({ remaining: 1, granted: 1, type: 'single' });
  });

  it('records a credit sale in the ledger when a price is provided', async () => {
    const before = Date.now();

    const response = await grantRequest(adminA, {
      userId: memberA1.actor.userId,
      credits: 10,
      expiresAt: futureDate(30).toISOString(),
      price: 25000,
      packageName: 'Pack 10 clases',
    });

    expect(response.status).toBe(201);

    const payment = await FeePaymentModel.findOne({
      tenantId: new Types.ObjectId(TENANT_A),
      userId: new Types.ObjectId(memberA1.actor.userId),
    }).lean();

    expect(payment).not.toBeNull();
    expect(payment).toMatchObject({
      amount: 25000,
      note: 'Pack 10 clases',
      period: new Date().toISOString().slice(0, 7),
    });
    expect(String(payment?.receivedBy)).toBe(adminA.actor.userId);
    expect(payment?.paidAt.getTime()).toBeGreaterThanOrEqual(before);
  });

  it('defaults the sale method to cash', async () => {
    const response = await grantRequest(adminA, {
      userId: memberA1.actor.userId,
      credits: 4,
      expiresAt: futureDate(30).toISOString(),
      price: 9000,
    });

    expect(response.status).toBe(201);

    const payment = await FeePaymentModel.findOne({
      userId: new Types.ObjectId(memberA1.actor.userId),
    }).lean();
    expect(payment?.method).toBe('cash');
  });

  it('records the chosen payment method on the sale', async () => {
    const response = await grantRequest(adminA, {
      userId: memberA1.actor.userId,
      credits: 4,
      expiresAt: futureDate(30).toISOString(),
      price: 9000,
      method: 'card',
    });

    expect(response.status).toBe(201);

    const payment = await FeePaymentModel.findOne({
      userId: new Types.ObjectId(memberA1.actor.userId),
    }).lean();
    expect(payment?.method).toBe('card');
  });

  it('rejects an unknown payment method', async () => {
    const response = await grantRequest(adminA, {
      userId: memberA1.actor.userId,
      credits: 4,
      expiresAt: futureDate(30).toISOString(),
      price: 9000,
      method: 'crypto',
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('uses a default note when the bundle has no name', async () => {
    const response = await grantRequest(adminA, {
      userId: memberA1.actor.userId,
      credits: 4,
      expiresAt: futureDate(30).toISOString(),
      price: 9000,
    });

    expect(response.status).toBe(201);

    const payment = await FeePaymentModel.findOne({
      userId: new Types.ObjectId(memberA1.actor.userId),
    }).lean();
    expect(payment).toMatchObject({ note: 'Paquete de créditos' });
  });

  it('records no sale when the price is omitted or zero', async () => {
    const omitted = await grantRequest(adminA, {
      userId: memberA1.actor.userId,
      credits: 5,
      expiresAt: futureDate(30).toISOString(),
    });
    const zero = await grantRequest(adminA, {
      userId: memberA1.actor.userId,
      credits: 5,
      expiresAt: futureDate(30).toISOString(),
      price: 0,
    });

    expect(omitted.status).toBe(201);
    expect(zero.status).toBe(201);
    expect(await FeePaymentModel.countDocuments({})).toBe(0);
  });

  it('scopes the credit sale to the token tenant', async () => {
    const response = await grantRequest(adminA, {
      userId: memberA1.actor.userId,
      credits: 5,
      expiresAt: futureDate(30).toISOString(),
      price: 12000,
    });

    expect(response.status).toBe(201);

    const sale = await FeePaymentModel.findOne({
      userId: new Types.ObjectId(memberA1.actor.userId),
    }).lean();
    expect(String(sale?.tenantId)).toBe(TENANT_A);
    expect(await FeePaymentModel.countDocuments({ tenantId: new Types.ObjectId(TENANT_B) })).toBe(
      0,
    );
  });

  it('shows a pass sale in the cash register', async () => {
    const response = await grantRequest(adminA, {
      userId: memberA1.actor.userId,
      credits: 10,
      expiresAt: futureDate(30).toISOString(),
      price: 25000,
      packageName: 'Pack 10 clases',
    });

    expect(response.status).toBe(201);

    const register = await request(app).get('/api/cash').set(readHeaders(adminA));

    expect(register.status).toBe(200);
    expect(register.body.sales).toHaveLength(1);
    expect(register.body.sales[0]).toMatchObject({
      userId: memberA1.actor.userId,
      userName: 'Member One',
      amount: 25000,
      receivedBy: adminA.actor.userId,
      note: 'Pack 10 clases',
    });
    expect(register.body.sales[0]).toMatchObject({ method: 'cash' });
    expect(register.body.totals).toMatchObject({ count: 1, amount: 25000, sales: 25000 });
  });

  it('still grants the pass when the ledger write fails', async () => {
    const ledger = vi
      .spyOn(FeePaymentModel, 'create')
      .mockRejectedValueOnce(new Error('ledger unavailable') as never);

    try {
      const response = await grantRequest(adminA, {
        userId: memberA1.actor.userId,
        credits: 6,
        expiresAt: futureDate(30).toISOString(),
        price: 15000,
      });

      expect(response.status).toBe(201);
      expect(await PassModel.countDocuments({ userId: memberA1.actor.userId })).toBe(1);
    } finally {
      ledger.mockRestore();
    }
  });

  it('rejects a negative price and an over-long package name', async () => {
    const negative = await grantRequest(adminA, {
      userId: memberA1.actor.userId,
      credits: 2,
      expiresAt: futureDate().toISOString(),
      price: -1,
    });
    const longName = await grantRequest(adminA, {
      userId: memberA1.actor.userId,
      credits: 2,
      expiresAt: futureDate().toISOString(),
      price: 1000,
      packageName: 'x'.repeat(41),
    });

    expect(negative.status).toBe(400);
    expect(negative.body.error.code).toBe('VALIDATION_ERROR');
    expect(longName.status).toBe(400);
    expect(longName.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('forbids members and coaches from granting', async () => {
    const member = await grantRequest(memberA1, {
      userId: memberA2.actor.userId,
      credits: 1,
      expiresAt: futureDate().toISOString(),
    });
    const coach = await grantRequest(coachA, {
      userId: memberA2.actor.userId,
      credits: 1,
      expiresAt: futureDate().toISOString(),
    });

    expect(member.status).toBe(403);
    expect(coach.status).toBe(403);
  });

  it('does not grant to a member of another tenant', async () => {
    const response = await grantRequest(adminA, {
      userId: memberB.actor.userId,
      credits: 5,
      expiresAt: futureDate().toISOString(),
    });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('MEMBER_NOT_FOUND');
  });

  it('rejects a non-positive balance, a missing expiry, and a past expiry', async () => {
    const zero = await grantRequest(adminA, {
      userId: memberA1.actor.userId,
      credits: 0,
      expiresAt: futureDate().toISOString(),
    });
    const missing = await grantRequest(adminA, {
      userId: memberA1.actor.userId,
      credits: 2,
    });
    const past = await grantRequest(adminA, {
      userId: memberA1.actor.userId,
      credits: 2,
      expiresAt: pastDate().toISOString(),
    });

    expect(zero.status).toBe(400);
    expect(zero.body.error.code).toBe('VALIDATION_ERROR');
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('PASS_FIELDS_REQUIRED');
    expect(past.status).toBe(400);
    expect(past.body.error.code).toBe('PASS_EXPIRY_INVALID');
  });
});

describe('GET /api/passes/me', () => {
  it('returns the member history and a summary of usable credits only', async () => {
    const activeId = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 5 });
    const expiredId = await seedPass(TENANT_A, memberA1.actor.userId, {
      credits: 3,
      expiresAt: pastDate(),
    });
    const exhaustedId = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 1 });
    await PassModel.updateOne({ _id: exhaustedId }, { $set: { remaining: 0 } });

    const response = await listMine(memberA1);

    expect(response.status).toBe(200);
    expect(response.body.passes.map((pass: { id: string }) => pass.id).sort()).toEqual(
      [activeId, expiredId, exhaustedId].sort(),
    );
    expect(response.body.summary).toEqual({
      availableCredits: 5,
      generalCredits: 5,
      personalCredits: 0,
      activePasses: 1,
      nextExpiresAt: expect.any(String),
    });
    expect(response.body.passes.find((pass: { id: string }) => pass.id === expiredId).active).toBe(
      false,
    );
    expect(
      response.body.passes.find((pass: { id: string }) => pass.id === exhaustedId).active,
    ).toBe(false);
  });

  it('never leaks passes from another tenant', async () => {
    await seedPass(TENANT_A, memberA1.actor.userId, { credits: 2 });
    await seedPass(TENANT_B, memberA1.actor.userId, { credits: 99 });

    const response = await listMine(memberA1);

    expect(response.status).toBe(200);
    expect(response.body.passes).toHaveLength(1);
    expect(response.body.summary.availableCredits).toBe(2);
  });
});

describe('GET /api/passes/user/:userId', () => {
  it('lets staff inspect a member bundle within the tenant', async () => {
    const passId = await seedPass(TENANT_A, memberA2.actor.userId, { credits: 4 });

    const response = await listForUser(receptionA, memberA2.actor.userId);

    expect(response.status).toBe(200);
    expect(response.body.passes.map((pass: { id: string }) => pass.id)).toEqual([passId]);
    expect(response.body.summary.availableCredits).toBe(4);
  });

  it('forbids members from inspecting another member', async () => {
    const response = await listForUser(memberA1, memberA2.actor.userId);

    expect(response.status).toBe(403);
  });

  it('does not enumerate a member of another tenant', async () => {
    const response = await listForUser(receptionA, memberB.actor.userId);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('MEMBER_NOT_FOUND');
  });
});

describe('booking consumes and refunds a credit', () => {
  it('rejects a booking without an active pass and keeps the seat free', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 2 });

    const response = await bookRequest(memberA1, sessionId);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('NO_ACTIVE_PASS');
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(0);
    expect(await BookingModel.countDocuments({ sessionId })).toBe(0);
  });

  it('rejects an expired pass', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 2 });
    await seedPass(TENANT_A, memberA1.actor.userId, { credits: 2, expiresAt: pastDate() });

    const response = await bookRequest(memberA1, sessionId);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('PASS_EXPIRED');
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(0);
  });

  it('consumes one credit and rejects a second booking once the bundle is empty', async () => {
    const activityId = await seedActivity(TENANT_A);
    const firstSession = await seedSession(TENANT_A, activityId, { capacity: 2 });
    const secondSession = await seedSession(TENANT_A, activityId, {
      capacity: 2,
      startAt: futureDate(8),
    });
    const passId = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 1 });

    const first = await bookRequest(memberA1, firstSession);
    const second = await bookRequest(memberA1, secondSession);

    expect(first.status).toBe(201);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('INSUFFICIENT_CREDITS');
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(0);
    expect((await ScheduledSessionModel.findById(firstSession).lean())?.bookedCount).toBe(1);
    expect((await ScheduledSessionModel.findById(secondSession).lean())?.bookedCount).toBe(0);
  });

  it('refunds the credit when the member cancels the booking', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 2 });
    const passId = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 1 });

    const booked = await bookRequest(memberA1, sessionId);
    const bookingId = booked.body.booking.id as string;

    expect(booked.status).toBe(201);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(0);

    const cancelled = await cancelRequest(memberA1, bookingId);

    expect(cancelled.status).toBe(204);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(1);
    expect((await BookingModel.findById(bookingId).lean())?.creditRefundedAt).toBeInstanceOf(Date);
  });

  it('releases the credit when the seat cannot be reserved', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 1, bookedCount: 1 });
    const passId = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 3 });

    const response = await bookRequest(memberA1, sessionId);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('SESSION_FULL');
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(3);
  });

  it('never overspends one credit under concurrent bookings', async () => {
    const activityId = await seedActivity(TENANT_A);
    const firstSession = await seedSession(TENANT_A, activityId, { capacity: 2 });
    const secondSession = await seedSession(TENANT_A, activityId, {
      capacity: 2,
      startAt: futureDate(8),
    });
    const passId = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 1 });

    const responses = await Promise.all([
      bookRequest(memberA1, firstSession),
      bookRequest(memberA1, secondSession),
    ]);

    expect(responses.filter((response) => response.status === 201)).toHaveLength(1);
    expect(
      responses
        .filter((response) => response.status === 409)
        .map((response) => response.body.error.code),
    ).toEqual(['INSUFFICIENT_CREDITS']);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(0);

    const bookedCounts = await Promise.all([
      ScheduledSessionModel.findById(firstSession).lean(),
      ScheduledSessionModel.findById(secondSession).lean(),
    ]);
    expect(bookedCounts.map((session) => session?.bookedCount).sort()).toEqual([0, 1]);
  });

  it('refunds the credit when the session is cancelled by staff', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 2 });
    const passId = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 1 });

    const booked = await bookRequest(memberA1, sessionId);
    expect(booked.status).toBe(201);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(0);

    const cancelled = await request(app)
      .delete(`/api/sessions/${sessionId}`)
      .set(writeHeaders(adminA));

    expect(cancelled.status).toBe(204);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(1);

    const booking = await BookingModel.findOne({ sessionId }).lean();
    expect(booking?.status).toBe('cancelled');
    expect(booking?.cancelledBy).toBe('session_cancelled');
  });
});
