import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { ActivityModel } from '../../src/models/activity.js';
import { BookingModel } from '../../src/models/booking.js';
import { NotificationModel } from '../../src/models/notification.js';
import { PassModel } from '../../src/models/pass.js';
import { ScheduledSessionModel } from '../../src/models/scheduled-session.js';
import { SessionPoolModel } from '../../src/models/session-pool.js';
import { UserModel } from '../../src/models/user.js';
import { createSession, readHeaders, writeHeaders, type TestSession } from '../helpers/session.js';
import {
  clearBookingData,
  futureDate,
  seedActivity,
  seedBooking,
  seedPass,
  seedSession,
  TENANT_A,
  TENANT_B,
} from '../helpers/booking-fixtures.js';

const app = buildApp({ apiBasePath: '/api' });

let mongo: MongoMemoryServer;
let memberA1: TestSession;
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
    SessionPoolModel.init(),
    BookingModel.init(),
    NotificationModel.init(),
    UserModel.init(),
  ]);

  memberA1 = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f811',
    email: 'member1@tenant-a.test',
    name: 'Member One',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  receptionA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f814',
    email: 'reception@tenant-a.test',
    name: 'Reception A',
    tenantId: TENANT_A,
    roles: ['reception'],
  });
  adminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f813',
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
  await seedPass(TENANT_A, memberA1.actor.userId, { credits: 100 });
});

function bookRequest(session: TestSession, sessionId: string) {
  return request(app).post(`/api/sessions/${sessionId}/bookings`).set(writeHeaders(session));
}

function removeRequest(session: TestSession, sessionId: string, bookingId: string) {
  return request(app)
    .delete(`/api/sessions/${sessionId}/bookings/${bookingId}`)
    .set(writeHeaders(session));
}

describe('DELETE /api/sessions/:sessionId/bookings/:bookingId', () => {
  it('removes a member, refunds the exact credit, releases the seat, notifies and hides the row', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 5 });
    const bookingResponse = await bookRequest(memberA1, sessionId);
    const bookingId = bookingResponse.body.booking.id as string;

    const passBefore = await PassModel.findOne({
      tenantId: new Types.ObjectId(TENANT_A),
      userId: new Types.ObjectId(memberA1.actor.userId),
    }).lean();
    expect(passBefore?.remaining).toBe(99);

    const response = await removeRequest(receptionA, sessionId, bookingId);

    expect(response.status).toBe(204);

    const stored = await BookingModel.findById(bookingId).lean();
    expect(stored?.status).toBe('cancelled');
    expect(stored?.cancelledBy).toBe('staff');

    const passAfter = await PassModel.findById(passBefore?._id).lean();
    expect(passAfter?.remaining).toBe(100);

    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(0);
    const pool = await SessionPoolModel.findOne({
      tenantId: new Types.ObjectId(TENANT_A),
    }).lean();
    expect(pool?.bookedCount).toBe(0);

    const notification = await NotificationModel.findOne({
      tenantId: new Types.ObjectId(TENANT_A),
      userId: new Types.ObjectId(memberA1.actor.userId),
      type: 'removed_from_session',
    }).lean();
    expect(notification?.body).toContain('Te quitaron de la clase de CrossFit');
    expect(notification?.body).toContain('Se te devolvieron 1 crédito.');
    expect(notification?.data).toMatchObject({ bookingId, credits: 1 });

    const roster = await request(app)
      .get(`/api/sessions/${sessionId}/bookings`)
      .set(readHeaders(receptionA));
    expect(roster.status).toBe(200);
    expect(roster.body.bookings).toHaveLength(0);
  });

  it('refunds the full 10 credits of a personalized booking', async () => {
    const activityId = await seedActivity(TENANT_A, { creditKind: 'personal', creditCost: 10 });
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 5 });
    await seedPass(TENANT_A, memberA1.actor.userId, { credits: 100, creditKind: 'personal' });

    const bookingResponse = await bookRequest(memberA1, sessionId);
    const bookingId = bookingResponse.body.booking.id as string;
    expect(bookingResponse.body.booking.creditsUsed).toBe(10);

    const personalBefore = await PassModel.findOne({
      tenantId: new Types.ObjectId(TENANT_A),
      userId: new Types.ObjectId(memberA1.actor.userId),
      creditKind: 'personal',
    }).lean();
    expect(personalBefore?.remaining).toBe(90);

    const response = await removeRequest(adminA, sessionId, bookingId);

    expect(response.status).toBe(204);
    const personalAfter = await PassModel.findById(personalBefore?._id).lean();
    expect(personalAfter?.remaining).toBe(100);
    expect((await BookingModel.findById(bookingId).lean())?.creditsUsed).toBe(10);

    const notification = await NotificationModel.findOne({
      userId: new Types.ObjectId(memberA1.actor.userId),
      type: 'removed_from_session',
    }).lean();
    expect(notification?.body).toContain('Se te devolvieron 10 créditos.');
  });

  it('forbids members from calling the staff endpoint', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { bookedCount: 1 });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);

    const response = await removeRequest(memberA1, sessionId, bookingId);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
    expect((await BookingModel.findById(bookingId).lean())?.status).toBe('booked');
  });

  it('is idempotent: a second call refunds and notifies only once', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 5 });
    const bookingResponse = await bookRequest(memberA1, sessionId);
    const bookingId = bookingResponse.body.booking.id as string;

    const pass = await PassModel.findOne({
      tenantId: new Types.ObjectId(TENANT_A),
      userId: new Types.ObjectId(memberA1.actor.userId),
    }).lean();
    const passId = pass?._id;

    expect((await removeRequest(receptionA, sessionId, bookingId)).status).toBe(204);
    expect((await removeRequest(receptionA, sessionId, bookingId)).status).toBe(204);

    expect((await PassModel.findById(passId).lean())?.remaining).toBe(100);
    expect(
      await NotificationModel.countDocuments({
        userId: new Types.ObjectId(memberA1.actor.userId),
        type: 'removed_from_session',
      }),
    ).toBe(1);
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(0);
  });

  it('returns 404 for an unknown booking and a foreign session', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 5 });
    const missing = await removeRequest(receptionA, sessionId, '64b7f0c2f1a2b3c4d5e6f899');
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('BOOKING_NOT_FOUND');

    const activityB = await seedActivity(TENANT_B);
    const sessionB = await seedSession(TENANT_B, activityB, { bookedCount: 1 });
    const bookingB = await seedBooking(TENANT_B, sessionB, memberB.actor.userId);

    const foreign = await removeRequest(receptionA, sessionB, bookingB);
    expect(foreign.status).toBe(404);
    expect(foreign.body.error.code).toBe('SESSION_NOT_FOUND');
  });

  it('lets a coach remove only from their own session', async () => {
    const activityId = await seedActivity(TENANT_A);
    const ownSession = await seedSession(TENANT_A, activityId, {
      capacity: 5,
      coachId: coachA.actor.userId,
      startAt: futureDate(7),
    });
    const otherSession = await seedSession(TENANT_A, activityId, {
      capacity: 5,
      coachId: '64b7f0c2f1a2b3c4d5e6f899',
      startAt: futureDate(8),
    });
    const ownBooking = await bookRequest(memberA1, ownSession);
    const otherBooking = await seedBooking(TENANT_A, otherSession, memberA1.actor.userId);

    const own = await removeRequest(coachA, ownSession, ownBooking.body.booking.id as string);
    const other = await removeRequest(coachA, otherSession, otherBooking);

    expect(own.status).toBe(204);
    expect(other.status).toBe(403);
    expect(other.body.error.code).toBe('FORBIDDEN');
  });
});
