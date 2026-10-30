import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { BookingModel } from '../../src/models/booking.js';
import { PassModel } from '../../src/models/pass.js';
import { ScheduledSessionModel } from '../../src/models/scheduled-session.js';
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
  seedTenantSettings,
  seedUser,
  seedWaitlistEntry,
  TENANT_A,
} from '../helpers/booking-fixtures.js';

const app = buildApp({ apiBasePath: '/api' });

let mongo: MongoMemoryServer;
let memberA1: TestSession;
let memberA2: TestSession;
let receptionA: TestSession;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());

  memberA1 = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6fc11',
    email: 'member1@tenant-a.test',
    name: 'Member One',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  memberA2 = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6fc12',
    email: 'member2@tenant-a.test',
    name: 'Member Two',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  receptionA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6fc13',
    email: 'reception@tenant-a.test',
    name: 'Reception A',
    tenantId: TENANT_A,
    roles: ['reception'],
  });
});

afterAll(async () => {
  await disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await clearBookingData();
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

describe('booking credit cost resolution', () => {
  it('charges one credit when neither the activity nor the tenant configures a cost', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId);
    const passId = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 3 });

    const response = await bookRequest(memberA1, sessionId);

    expect(response.status).toBe(201);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(2);
  });

  it('consumes the activity override and refunds exactly that amount on cancel', async () => {
    const activityId = await seedActivity(TENANT_A, { creditCost: 2 });
    const sessionId = await seedSession(TENANT_A, activityId);
    const passId = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 5 });

    const booked = await bookRequest(memberA1, sessionId);
    expect(booked.status).toBe(201);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(3);

    const bookingId = booked.body.booking.id as string;
    const stored = await BookingModel.findById(bookingId).lean();
    expect(stored?.creditsUsed).toBe(2);

    const cancelled = await cancelRequest(memberA1, bookingId);
    expect(cancelled.status).toBe(204);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(5);
  });

  it('uses the tenant default when the activity inherits it', async () => {
    await seedTenantSettings(TENANT_A, { creditsPerClass: 3 });
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId);
    const passId = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 4 });

    const response = await bookRequest(memberA1, sessionId);

    expect(response.status).toBe(201);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(1);
  });

  it('lets the activity override win over the tenant default', async () => {
    await seedTenantSettings(TENANT_A, { creditsPerClass: 3 });
    const activityId = await seedActivity(TENANT_A, { creditCost: 2 });
    const sessionId = await seedSession(TENANT_A, activityId);
    const passId = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 4 });

    const response = await bookRequest(memberA1, sessionId);

    expect(response.status).toBe(201);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(2);
  });

  it('rejects a balance below the resolved cost and leaks no seat', async () => {
    const activityId = await seedActivity(TENANT_A, { creditCost: 2 });
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 2 });
    const passId = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 1 });

    const response = await bookRequest(memberA1, sessionId);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('PASS_EXHAUSTED');
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(1);
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(0);
    expect(await BookingModel.countDocuments({ sessionId })).toBe(0);
  });

  it('still covers a multi-credit class for free with an active membership', async () => {
    const activityId = await seedActivity(TENANT_A, { creditCost: 2 });
    const sessionId = await seedSession(TENANT_A, activityId);
    const membershipId = await seedMembership(TENANT_A, memberA1.actor.userId, {
      startsAt: pastDate(1),
      endsAt: futureDate(30),
    });

    const response = await bookRequest(memberA1, sessionId);

    expect(response.status).toBe(201);
    expect(response.body.booking.membershipId).toBe(membershipId);
    expect(await PassModel.countDocuments({ userId: memberA1.actor.userId })).toBe(0);
    const stored = await BookingModel.findOne({ sessionId }).lean();
    expect(stored?.creditsUsed).toBe(0);
  });

  it('charges the target member the resolved cost on an on-behalf booking', async () => {
    await seedUser(memberA2.actor.userId, {
      tenantId: TENANT_A,
      name: 'Member Two',
      email: 'member2@tenant-a.test',
    });
    const activityId = await seedActivity(TENANT_A, { creditCost: 3 });
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 4 });
    const passId = await seedPass(TENANT_A, memberA2.actor.userId, { credits: 5 });

    const response = await bookOnBehalfRequest(receptionA, sessionId, memberA2.actor.userId);

    expect(response.status).toBe(201);
    expect(response.body.booking.userId).toBe(memberA2.actor.userId);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(2);
  });
});

describe('waitlist promotion cost', () => {
  it('promotes a waiter at the resolved cost and refunds it on cancel', async () => {
    const activityId = await seedActivity(TENANT_A, { creditCost: 2 });
    const sessionId = await seedSession(TENANT_A, activityId, {
      capacity: 1,
      bookedCount: 1,
    });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);
    await seedWaitlistEntry(TENANT_A, sessionId, memberA2.actor.userId);
    const passId = await seedPass(TENANT_A, memberA2.actor.userId, { credits: 3 });

    const cancelled = await cancelRequest(memberA1, bookingId);
    expect(cancelled.status).toBe(204);

    const promoted = await BookingModel.findOne({
      sessionId,
      userId: memberA2.actor.userId,
      status: 'booked',
    }).lean();
    expect(promoted).not.toBeNull();
    expect(promoted?.creditsUsed).toBe(2);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(1);

    const promotedCancelled = await cancelRequest(memberA2, String(promoted?._id));
    expect(promotedCancelled.status).toBe(204);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(3);
  });
});
