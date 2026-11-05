import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { ActivityModel } from '../../src/models/activity.js';
import { BookingModel } from '../../src/models/booking.js';
import { PassModel } from '../../src/models/pass.js';
import { ScheduledSessionModel } from '../../src/models/scheduled-session.js';
import { SessionPoolModel } from '../../src/models/session-pool.js';
import { UserModel } from '../../src/models/user.js';
import { WaitlistEntryModel } from '../../src/models/waitlist-entry.js';
import { createBookingService } from '../../src/modules/bookings/bookings.service.js';
import { noopNotificationPort } from '../../src/modules/bookings/ports.js';
import { createPassService } from '../../src/modules/passes/passes.service.js';
import { promoteNextWaiter } from '../../src/modules/waitlist/promotion.js';
import { createSession, readHeaders, writeHeaders, type TestSession } from '../helpers/session.js';
import {
  clearBookingData,
  futureDate,
  pastDate,
  seedActivity,
  seedBooking,
  seedPass,
  seedSession,
  seedUser,
  seedWaitlistEntry,
  TENANT_A,
  TENANT_B,
} from '../helpers/booking-fixtures.js';

const app = buildApp({ apiBasePath: '/api' });

let mongo: MongoMemoryServer;
let memberA1: TestSession;
let memberA2: TestSession;
let memberA3: TestSession;
let receptionA: TestSession;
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
    WaitlistEntryModel.init(),
    UserModel.init(),
  ]);

  memberA1 = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f711',
    email: 'member1@tenant-a.test',
    name: 'Member One',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  memberA2 = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f712',
    email: 'member2@tenant-a.test',
    name: 'Member Two',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  memberA3 = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f713',
    email: 'member3@tenant-a.test',
    name: 'Member Three',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  receptionA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f714',
    email: 'reception@tenant-a.test',
    name: 'Reception A',
    tenantId: TENANT_A,
    roles: ['reception'],
  });
  coachA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f715',
    email: 'coach@tenant-a.test',
    name: 'Coach A',
    tenantId: TENANT_A,
    roles: ['coach'],
  });
  memberB = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f721',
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
});

function joinRequest(session: TestSession, sessionId: string) {
  return request(app).post(`/api/sessions/${sessionId}/waitlist`).set(writeHeaders(session));
}

function leaveRequest(session: TestSession, entryId: string) {
  return request(app).delete(`/api/waitlist/${entryId}`).set(writeHeaders(session));
}

describe('POST /api/sessions/:sessionId/waitlist', () => {
  it('joins a full session with a derived FIFO position', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 1, bookedCount: 1 });

    const first = await joinRequest(memberA1, sessionId);
    const second = await joinRequest(memberA2, sessionId);

    expect(first.status).toBe(201);
    expect(first.body.position).toBe(1);
    expect(first.body.waitlistEntry).toMatchObject({
      sessionId,
      userId: memberA1.actor.userId,
      status: 'waiting',
      position: 1,
    });
    expect(second.status).toBe(201);
    expect(second.body.position).toBe(2);
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(1);
  });

  it('rejects a session that still has free seats', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 2 });

    const response = await joinRequest(memberA1, sessionId);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('SESSION_AVAILABLE');
  });

  it('rejects a duplicate waiting entry', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 1, bookedCount: 1 });

    await joinRequest(memberA1, sessionId);
    const duplicate = await joinRequest(memberA1, sessionId);

    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('ALREADY_WAITLISTED');
    expect(await WaitlistEntryModel.countDocuments({ sessionId })).toBe(1);
  });

  it('rejects a member who already holds a booking', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      capacity: 1,
      bookedCount: 1,
    });
    await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);

    const response = await joinRequest(memberA1, sessionId);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('ALREADY_BOOKED');
  });

  it('rejects started and cancelled sessions', async () => {
    const activityId = await seedActivity(TENANT_A);
    const startedId = await seedSession(TENANT_A, activityId, {
      startAt: pastDate(),
      capacity: 1,
      bookedCount: 1,
    });
    const cancelledId = await seedSession(TENANT_A, activityId, {
      status: 'cancelled',
      capacity: 1,
      bookedCount: 1,
    });

    const started = await joinRequest(memberA1, startedId);
    const cancelled = await joinRequest(memberA1, cancelledId);

    expect(started.status).toBe(409);
    expect(started.body.error.code).toBe('SESSION_STARTED');
    expect(cancelled.status).toBe(409);
    expect(cancelled.body.error.code).toBe('SESSION_CANCELLED');
  });

  it('does not enumerate another tenant session', async () => {
    const activityB = await seedActivity(TENANT_B);
    const sessionB = await seedSession(TENANT_B, activityB, { capacity: 1, bookedCount: 1 });

    const response = await joinRequest(memberA1, sessionB);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('SESSION_NOT_FOUND');
  });
});

describe('GET /api/waitlist/me', () => {
  it('is self-scoped and newest first', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 2, bookedCount: 2 });
    const older = await seedWaitlistEntry(TENANT_A, sessionId, memberA1.actor.userId, {
      joinedAt: new Date(Date.now() - 120_000),
    });
    const newer = await seedWaitlistEntry(TENANT_A, sessionId, memberA1.actor.userId, {
      status: 'cancelled',
      joinedAt: new Date(Date.now() - 60_000),
    });
    await seedWaitlistEntry(TENANT_A, sessionId, memberA2.actor.userId, {});

    const response = await request(app).get('/api/waitlist/me').set(readHeaders(memberA1));

    expect(response.status).toBe(200);
    expect(response.body.waitlist.map((entry: { id: string }) => entry.id)).toEqual([newer, older]);
  });
});

describe('DELETE /api/waitlist/:id', () => {
  it('lets the owner leave without promoting anyone', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 1, bookedCount: 1 });
    await seedBooking(TENANT_A, sessionId, memberA2.actor.userId);
    const entryId = await seedWaitlistEntry(TENANT_A, sessionId, memberA1.actor.userId);

    const response = await leaveRequest(memberA1, entryId);

    expect(response.status).toBe(204);
    expect((await WaitlistEntryModel.findById(entryId).lean())?.status).toBe('cancelled');
    expect(await BookingModel.countDocuments({ sessionId })).toBe(1);
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(1);
  });

  it('forbids other members and coaches but lets reception cancel on behalf', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 1, bookedCount: 1 });
    const entryId = await seedWaitlistEntry(TENANT_A, sessionId, memberA1.actor.userId);

    const otherMember = await leaveRequest(memberA2, entryId);
    const coach = await leaveRequest(coachA, entryId);
    const reception = await leaveRequest(receptionA, entryId);

    expect(otherMember.status).toBe(403);
    expect(coach.status).toBe(403);
    expect(reception.status).toBe(204);
  });

  it('does not enumerate another tenant entry', async () => {
    const activityB = await seedActivity(TENANT_B);
    const sessionB = await seedSession(TENANT_B, activityB, { capacity: 1, bookedCount: 1 });
    const entryB = await seedWaitlistEntry(TENANT_B, sessionB, memberB.actor.userId);

    const response = await leaveRequest(memberA1, entryB);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('WAITLIST_ENTRY_NOT_FOUND');
  });
});

describe('GET /api/sessions/:id/waitlist', () => {
  it('returns the staff-only roster in FIFO order with positions', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 1, bookedCount: 1 });
    await seedWaitlistEntry(TENANT_A, sessionId, memberA1.actor.userId, {
      joinedAt: new Date(Date.now() - 120_000),
    });
    await seedWaitlistEntry(TENANT_A, sessionId, memberA2.actor.userId, {
      joinedAt: new Date(Date.now() - 60_000),
    });

    const roster = await request(app)
      .get(`/api/sessions/${sessionId}/waitlist`)
      .set(readHeaders(receptionA));
    const forbidden = await request(app)
      .get(`/api/sessions/${sessionId}/waitlist`)
      .set(readHeaders(memberA1));

    expect(roster.status).toBe(200);
    expect(roster.body.waitlist.map((entry: { userId: string }) => entry.userId)).toEqual([
      memberA1.actor.userId,
      memberA2.actor.userId,
    ]);
    expect(roster.body.waitlist.map((entry: { position: number }) => entry.position)).toEqual([
      1, 2,
    ]);
    expect(forbidden.status).toBe(403);
  });

  it('includes member identity without changing FIFO order or positions', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 1, bookedCount: 1 });
    await seedWaitlistEntry(TENANT_A, sessionId, memberA1.actor.userId, {
      joinedAt: new Date(Date.now() - 120_000),
    });
    await seedWaitlistEntry(TENANT_A, sessionId, memberA2.actor.userId, {
      joinedAt: new Date(Date.now() - 60_000),
    });
    await seedUser(memberA1.actor.userId, {
      tenantId: TENANT_A,
      name: 'Member One',
      email: 'member1@tenant-a.test',
    });
    await seedUser(memberA2.actor.userId, {
      tenantId: TENANT_A,
      name: 'Member Two',
      email: 'member2@tenant-a.test',
    });

    const roster = await request(app)
      .get(`/api/sessions/${sessionId}/waitlist`)
      .set(readHeaders(receptionA));

    expect(roster.status).toBe(200);
    expect(roster.body.waitlist.map((entry: { userId: string }) => entry.userId)).toEqual([
      memberA1.actor.userId,
      memberA2.actor.userId,
    ]);
    expect(roster.body.waitlist.map((entry: { position: number }) => entry.position)).toEqual([
      1, 2,
    ]);
    expect(
      roster.body.waitlist.map((entry: { member: { name: string } }) => entry.member.name),
    ).toEqual(['Member One', 'Member Two']);
  });
});

describe('waitlist promotion', () => {
  it('promotes the earliest waiter exactly once and consumes one credit', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: futureDate(),
      capacity: 1,
      bookedCount: 1,
    });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);
    const entryId = await seedWaitlistEntry(TENANT_A, sessionId, memberA2.actor.userId);
    const passId = await seedPass(TENANT_A, memberA2.actor.userId, { credits: 3 });

    const response = await request(app)
      .delete(`/api/bookings/${bookingId}`)
      .set(writeHeaders(memberA1));

    expect(response.status).toBe(204);

    const promoted = await BookingModel.findOne({
      sessionId,
      userId: memberA2.actor.userId,
      status: 'booked',
    }).lean();
    expect(promoted).not.toBeNull();
    expect(String(promoted?.passId)).toBe(passId);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(2);
    expect((await WaitlistEntryModel.findById(entryId).lean())?.status).toBe('promoted');
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(1);

    // A second pass has no waiting entry and must not duplicate or re-charge.
    await promoteNextWaiter({
      tenantId: new Types.ObjectId(TENANT_A),
      sessionId: new Types.ObjectId(sessionId),
      passService: createPassService(),
      notification: noopNotificationPort,
    });
    expect(await BookingModel.countDocuments({ sessionId, userId: memberA2.actor.userId })).toBe(1);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(2);
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(1);
  });

  it('skips a waiter without a usable pass and promotes the next one', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: futureDate(),
      capacity: 1,
      bookedCount: 1,
    });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);
    // The earliest waiter cannot pay for the seat.
    const creditlessEntry = await seedWaitlistEntry(TENANT_A, sessionId, memberA2.actor.userId, {
      joinedAt: new Date(Date.now() - 60_000),
    });
    const nextEntry = await seedWaitlistEntry(TENANT_A, sessionId, memberA3.actor.userId, {
      joinedAt: new Date(Date.now() - 30_000),
    });
    const passId = await seedPass(TENANT_A, memberA3.actor.userId, { credits: 2 });

    const response = await request(app)
      .delete(`/api/bookings/${bookingId}`)
      .set(writeHeaders(memberA1));

    expect(response.status).toBe(204);
    // The credit-less waiter keeps their queue position and is retried later.
    expect((await WaitlistEntryModel.findById(creditlessEntry).lean())?.status).toBe('waiting');
    expect((await WaitlistEntryModel.findById(nextEntry).lean())?.status).toBe('promoted');
    expect(await BookingModel.exists({ sessionId, userId: memberA2.actor.userId })).toBeNull();

    const promoted = await BookingModel.findOne({
      sessionId,
      userId: memberA3.actor.userId,
      status: 'booked',
    }).lean();
    expect(promoted).not.toBeNull();
    expect(String(promoted?.passId)).toBe(passId);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(1);
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(1);
  });

  it('refunds the credit when a promoted booking is cancelled', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: futureDate(),
      capacity: 1,
      bookedCount: 1,
    });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);
    await seedWaitlistEntry(TENANT_A, sessionId, memberA2.actor.userId);
    const passId = await seedPass(TENANT_A, memberA2.actor.userId, { credits: 1 });

    await request(app).delete(`/api/bookings/${bookingId}`).set(writeHeaders(memberA1));

    const promoted = await BookingModel.findOne({
      sessionId,
      userId: memberA2.actor.userId,
      status: 'booked',
    }).lean();
    expect(promoted).not.toBeNull();
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(0);

    const cancelled = await request(app)
      .delete(`/api/bookings/${String(promoted?._id)}`)
      .set(writeHeaders(memberA2));

    expect(cancelled.status).toBe(204);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(1);
    expect((await BookingModel.findById(promoted?._id).lean())?.creditRefundedAt).toBeInstanceOf(
      Date,
    );
  });

  it('expires a non-bookable waiter and promotes the next one', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: futureDate(),
      capacity: 2,
      bookedCount: 2,
    });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);
    // Simulates the documented race: the earliest waiter already got a booking.
    await seedBooking(TENANT_A, sessionId, memberA2.actor.userId);
    const racingEntry = await seedWaitlistEntry(TENANT_A, sessionId, memberA2.actor.userId, {
      joinedAt: new Date(Date.now() - 120_000),
    });
    const nextEntry = await seedWaitlistEntry(TENANT_A, sessionId, coachA.actor.userId, {
      joinedAt: new Date(Date.now() - 60_000),
    });
    await seedPass(TENANT_A, coachA.actor.userId, { credits: 1 });

    const response = await request(app)
      .delete(`/api/bookings/${bookingId}`)
      .set(writeHeaders(memberA1));

    expect(response.status).toBe(204);
    expect((await WaitlistEntryModel.findById(racingEntry).lean())?.status).toBe('expired');
    expect((await WaitlistEntryModel.findById(nextEntry).lean())?.status).toBe('promoted');
    expect(
      await BookingModel.findOne({
        sessionId,
        userId: coachA.actor.userId,
        status: 'booked',
      }).lean(),
    ).not.toBeNull();
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(2);
  });

  it('does not roll back cancellation when the notification port throws', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: futureDate(),
      capacity: 1,
      bookedCount: 1,
    });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);
    const entryId = await seedWaitlistEntry(TENANT_A, sessionId, memberA2.actor.userId);
    await seedPass(TENANT_A, memberA2.actor.userId, { credits: 1 });

    const service = createBookingService({
      notificationPort: {
        async waitlistPromoted() {
          throw new Error('notification transport down');
        },
        async memberRemoved() {
          throw new Error('notification transport down');
        },
        async sessionAvailableAgain() {
          throw new Error('notification transport down');
        },
      },
    });

    await expect(
      service.cancel(TENANT_A, memberA1.actor.userId, ['member'], bookingId),
    ).resolves.toBeUndefined();

    expect((await BookingModel.findById(bookingId).lean())?.status).toBe('cancelled');
    expect((await WaitlistEntryModel.findById(entryId).lean())?.status).toBe('promoted');
    expect(
      await BookingModel.findOne({
        sessionId,
        userId: memberA2.actor.userId,
        status: 'booked',
      }).lean(),
    ).not.toBeNull();
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(1);
  });
});
