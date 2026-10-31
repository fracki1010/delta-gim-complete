import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { BookingModel } from '../../src/models/booking.js';
import { MembershipModel } from '../../src/models/membership.js';
import { PassModel } from '../../src/models/pass.js';
import { ScheduledSessionModel } from '../../src/models/scheduled-session.js';
import { SessionPoolModel } from '../../src/models/session-pool.js';
import { UserModel } from '../../src/models/user.js';
import { WaitlistEntryModel } from '../../src/models/waitlist-entry.js';
import { createSession, writeHeaders, type TestSession } from '../helpers/session.js';
import {
  clearBookingData,
  futureDate,
  pastDate,
  seedActivity,
  seedBooking,
  seedMembership,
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
let receptionA: TestSession;
let memberB: TestSession;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
  await Promise.all([
    BookingModel.init(),
    MembershipModel.init(),
    PassModel.init(),
    ScheduledSessionModel.init(),
    SessionPoolModel.init(),
    UserModel.init(),
    WaitlistEntryModel.init(),
  ]);

  memberA1 = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6fa11',
    email: 'member1@tenant-a.test',
    name: 'Member One',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  memberA2 = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6fa12',
    email: 'member2@tenant-a.test',
    name: 'Member Two',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  receptionA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6fa13',
    email: 'reception@tenant-a.test',
    name: 'Reception A',
    tenantId: TENANT_A,
    roles: ['reception'],
  });
  memberB = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6fa21',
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

function bookRequest(session: TestSession, sessionId: string) {
  return request(app).post(`/api/sessions/${sessionId}/bookings`).set(writeHeaders(session));
}

function bookOnBehalfRequest(session: TestSession, sessionId: string, userId: string) {
  return request(app)
    .post(`/api/sessions/${sessionId}/bookings/on-behalf`)
    .set(writeHeaders(session))
    .send({ userId });
}

function cancelRequest(session: TestSession, bookingId: string) {
  return request(app).delete(`/api/bookings/${bookingId}`).set(writeHeaders(session));
}

describe('booking coverage by an active membership', () => {
  it('books without a pass and records the membership', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 2 });
    const membershipId = await seedMembership(TENANT_A, memberA1.actor.userId, {
      startsAt: pastDate(1),
      endsAt: futureDate(30),
    });

    const response = await bookRequest(memberA1, sessionId);

    expect(response.status).toBe(201);
    expect(response.body.booking).toMatchObject({
      userId: memberA1.actor.userId,
      status: 'booked',
      membershipId,
    });
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(1);
    expect(await PassModel.countDocuments({ userId: memberA1.actor.userId })).toBe(0);

    const stored = await BookingModel.findOne({ sessionId }).lean();
    expect(String(stored?.membershipId)).toBe(membershipId);
    expect(stored?.passId).toBeNull();
  });

  it('leaves an existing credit balance untouched', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 2 });
    const passId = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 5 });
    await seedMembership(TENANT_A, memberA1.actor.userId, {
      startsAt: pastDate(1),
      endsAt: futureDate(30),
    });

    const response = await bookRequest(memberA1, sessionId);

    expect(response.status).toBe(201);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(5);
  });
});

describe('credit fallback', () => {
  it('uses a credit when the membership has expired', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 2 });
    const passId = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 2 });
    await seedMembership(TENANT_A, memberA1.actor.userId, {
      startsAt: pastDate(90),
      endsAt: pastDate(60),
    });

    const response = await bookRequest(memberA1, sessionId);

    expect(response.status).toBe(201);
    expect(response.body.booking.membershipId).toBeNull();
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(1);
  });

  it('uses a credit when the member has no membership at all', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 2 });
    const passId = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 1 });

    const response = await bookRequest(memberA1, sessionId);

    expect(response.status).toBe(201);
    expect(response.body.booking.membershipId).toBeNull();
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(0);
  });
});

describe('cancellation and the credit ledger', () => {
  it('never refunds a membership booking', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 2 });
    const passId = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 4 });
    await seedMembership(TENANT_A, memberA1.actor.userId, {
      startsAt: pastDate(1),
      endsAt: futureDate(30),
    });

    const booked = await bookRequest(memberA1, sessionId);
    const bookingId = booked.body.booking.id as string;
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(4);

    const cancelled = await cancelRequest(memberA1, bookingId);

    expect(cancelled.status).toBe(204);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(4);
    expect((await BookingModel.findById(bookingId).lean())?.creditRefundedAt).toBeUndefined();
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(0);
  });

  it('still refunds a credit booking', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 2 });
    const passId = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 1 });

    const booked = await bookRequest(memberA1, sessionId);
    const bookingId = booked.body.booking.id as string;
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(0);

    const cancelled = await cancelRequest(memberA1, bookingId);

    expect(cancelled.status).toBe(204);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(1);
    expect((await BookingModel.findById(bookingId).lean())?.creditRefundedAt).toBeInstanceOf(Date);
  });
});

describe('on-behalf booking', () => {
  it('covers the target member with their active membership', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 4 });
    const membershipId = await seedMembership(TENANT_A, memberA2.actor.userId, {
      startsAt: pastDate(1),
      endsAt: futureDate(30),
    });

    const response = await bookOnBehalfRequest(receptionA, sessionId, memberA2.actor.userId);

    expect(response.status).toBe(201);
    expect(response.body.booking).toMatchObject({
      userId: memberA2.actor.userId,
      membershipId,
    });
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(1);
    expect(await PassModel.countDocuments({ userId: memberA2.actor.userId })).toBe(0);
  });
});

describe('waitlist promotion coverage', () => {
  it('promotes a member covered by an active membership without a pass', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: futureDate(),
      capacity: 1,
      bookedCount: 1,
    });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);
    const entryId = await seedWaitlistEntry(TENANT_A, sessionId, memberA2.actor.userId);
    const membershipId = await seedMembership(TENANT_A, memberA2.actor.userId, {
      startsAt: pastDate(1),
      endsAt: futureDate(30),
    });

    const response = await cancelRequest(memberA1, bookingId);

    expect(response.status).toBe(204);
    const promoted = await BookingModel.findOne({
      sessionId,
      userId: memberA2.actor.userId,
      status: 'booked',
    }).lean();
    expect(promoted).not.toBeNull();
    expect(String(promoted?.membershipId)).toBe(membershipId);
    expect(promoted?.passId).toBeNull();
    expect((await WaitlistEntryModel.findById(entryId).lean())?.status).toBe('promoted');
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(1);
    expect(await PassModel.countDocuments({ userId: memberA2.actor.userId })).toBe(0);
  });

  it('keeps an expired member without credit in the queue instead of seating them', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: futureDate(),
      capacity: 1,
      bookedCount: 1,
    });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);
    const entryId = await seedWaitlistEntry(TENANT_A, sessionId, memberA2.actor.userId);
    await seedMembership(TENANT_A, memberA2.actor.userId, {
      startsAt: pastDate(90),
      endsAt: pastDate(60),
    });

    const response = await cancelRequest(memberA1, bookingId);

    expect(response.status).toBe(204);
    expect((await WaitlistEntryModel.findById(entryId).lean())?.status).toBe('waiting');
    expect(await BookingModel.countDocuments({ sessionId, userId: memberA2.actor.userId })).toBe(0);
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(0);
  });
});
