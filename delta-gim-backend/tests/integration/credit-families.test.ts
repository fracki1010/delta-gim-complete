import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { BookingModel } from '../../src/models/booking.js';
import { PassModel } from '../../src/models/pass.js';
import { ScheduledSessionModel } from '../../src/models/scheduled-session.js';
import { createSession, readHeaders, writeHeaders, type TestSession } from '../helpers/session.js';
import {
  clearBookingData,
  futureDate,
  pastDate,
  seedActivity,
  seedBooking,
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
    userId: '64b7f0c2f1a2b3c4d5e6fd11',
    email: 'member1@tenant-a.test',
    name: 'Member One',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  memberA2 = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6fd12',
    email: 'member2@tenant-a.test',
    name: 'Member Two',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  receptionA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6fd13',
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

async function remaining(passId: string): Promise<number | undefined> {
  return (await PassModel.findById(passId).lean())?.remaining;
}

describe('group activities only spend general credits', () => {
  it('refuses personal credits for a group class and keeps the seat free', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 2 });
    const personalPassId = await seedPass(TENANT_A, memberA1.actor.userId, {
      credits: 5,
      creditKind: 'personal',
    });

    const response = await bookRequest(memberA1, sessionId);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('CREDIT_KIND_UNAVAILABLE');
    expect(response.body.error.message).toContain('generales');
    expect(await remaining(personalPassId)).toBe(5);
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(0);
    expect(await BookingModel.countDocuments({ sessionId })).toBe(0);
  });

  it('consumes general credits from a general pass', async () => {
    const activityId = await seedActivity(TENANT_A, { creditCost: 2 });
    const sessionId = await seedSession(TENANT_A, activityId);
    const passId = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 5 });

    const response = await bookRequest(memberA1, sessionId);

    expect(response.status).toBe(201);
    expect(await remaining(passId)).toBe(3);
  });
});

describe('personalized activities', () => {
  it('spends one personal credit when the member holds a personal pass', async () => {
    const activityId = await seedActivity(TENANT_A, { creditKind: 'personal' });
    const sessionId = await seedSession(TENANT_A, activityId);
    const personalPassId = await seedPass(TENANT_A, memberA1.actor.userId, {
      credits: 3,
      creditKind: 'personal',
    });
    const generalPassId = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 10 });

    const response = await bookRequest(memberA1, sessionId);

    expect(response.status).toBe(201);
    expect(await remaining(personalPassId)).toBe(2);
    expect(await remaining(generalPassId)).toBe(10);

    const booking = await BookingModel.findById(response.body.booking.id as string).lean();
    expect(booking?.creditsUsed).toBe(1);
    expect(String(booking?.passId)).toBe(personalPassId);
  });

  it('uses the tenant class rate when a personalized activity has no cost', async () => {
    await seedTenantSettings(TENANT_A, { creditsPerClass: 10 });
    const activityId = await seedActivity(TENANT_A, { creditKind: 'personal' });
    const sessionId = await seedSession(TENANT_A, activityId);
    const personalPassId = await seedPass(TENANT_A, memberA1.actor.userId, {
      credits: 30,
      creditKind: 'personal',
    });

    const response = await bookRequest(memberA1, sessionId);

    expect(response.status).toBe(201);
    expect(await remaining(personalPassId)).toBe(20);
    const booking = await BookingModel.findById(response.body.booking.id as string).lean();
    expect(booking?.creditsUsed).toBe(10);
  });

  it('honours the activity override in personal credits', async () => {
    const activityId = await seedActivity(TENANT_A, { creditKind: 'personal', creditCost: 2 });
    const sessionId = await seedSession(TENANT_A, activityId);
    const personalPassId = await seedPass(TENANT_A, memberA1.actor.userId, {
      credits: 5,
      creditKind: 'personal',
    });

    const response = await bookRequest(memberA1, sessionId);

    expect(response.status).toBe(201);
    expect(await remaining(personalPassId)).toBe(3);
  });

  it('falls back to general credits and refunds exactly that amount', async () => {
    await seedTenantSettings(TENANT_A, { generalCreditsForPersonal: 4 });
    const activityId = await seedActivity(TENANT_A, { creditKind: 'personal' });
    const sessionId = await seedSession(TENANT_A, activityId);
    const passId = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 10 });

    const booked = await bookRequest(memberA1, sessionId);

    expect(booked.status).toBe(201);
    expect(await remaining(passId)).toBe(6);

    const bookingId = booked.body.booking.id as string;
    expect((await BookingModel.findById(bookingId).lean())?.creditsUsed).toBe(4);

    const cancelled = await cancelRequest(memberA1, bookingId);
    expect(cancelled.status).toBe(204);
    expect(await remaining(passId)).toBe(10);
  });

  it('rejects when the member has neither family', async () => {
    const activityId = await seedActivity(TENANT_A, { creditKind: 'personal' });
    const sessionId = await seedSession(TENANT_A, activityId);

    const response = await bookRequest(memberA1, sessionId);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('NO_ACTIVE_PASS');
    expect(await BookingModel.countDocuments({ sessionId })).toBe(0);
  });

  it('charges the target member through the on-behalf pipeline', async () => {
    await seedTenantSettings(TENANT_A, { generalCreditsForPersonal: 2 });
    const activityId = await seedActivity(TENANT_A, { creditKind: 'personal' });
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 4 });
    const passId = await seedPass(TENANT_A, memberA2.actor.userId, { credits: 5 });

    const response = await bookOnBehalfRequest(receptionA, sessionId, memberA2.actor.userId);

    expect(response.status).toBe(201);
    expect(response.body.booking.userId).toBe(memberA2.actor.userId);
    expect(await remaining(passId)).toBe(3);
  });

  it('charges a promoted waiter the same fallback amount', async () => {
    await seedTenantSettings(TENANT_A, { generalCreditsForPersonal: 3 });
    const activityId = await seedActivity(TENANT_A, { creditKind: 'personal' });
    const sessionId = await seedSession(TENANT_A, activityId, {
      capacity: 1,
      bookedCount: 1,
    });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);
    await seedWaitlistEntry(TENANT_A, sessionId, memberA2.actor.userId);
    const passId = await seedPass(TENANT_A, memberA2.actor.userId, { credits: 8 });

    const cancelled = await cancelRequest(memberA1, bookingId);
    expect(cancelled.status).toBe(204);

    const promoted = await BookingModel.findOne({
      sessionId,
      userId: memberA2.actor.userId,
      status: 'booked',
    }).lean();
    expect(promoted?.creditsUsed).toBe(3);
    expect(String(promoted?.passId)).toBe(passId);
    expect(await remaining(passId)).toBe(5);
  });

  it('treats legacy passes without a creditKind as general', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId);
    const now = new Date();
    const inserted = await PassModel.collection.insertOne({
      tenantId: new Types.ObjectId(TENANT_A),
      userId: new Types.ObjectId(memberA1.actor.userId),
      remaining: 2,
      granted: 2,
      type: 'pack',
      expiresAt: futureDate(30),
      grantedBy: new Types.ObjectId(),
      createdAt: now,
      updatedAt: now,
    } as never);

    const summary = await request(app).get('/api/passes/me').set(readHeaders(memberA1));
    expect(summary.body.summary.generalCredits).toBe(2);

    const response = await bookRequest(memberA1, sessionId);
    expect(response.status).toBe(201);
    expect((await PassModel.findById(inserted.insertedId).lean())?.remaining).toBe(1);
  });
});

describe('precise credit failure reasons', () => {
  it('reports NO_ACTIVE_PASS when the member holds no pass at all', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId);

    const response = await bookRequest(memberA1, sessionId);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('NO_ACTIVE_PASS');
  });

  it('reports PASS_EXPIRED when every pass has expired', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId);
    await seedPass(TENANT_A, memberA1.actor.userId, { credits: 5, expiresAt: pastDate() });

    const response = await bookRequest(memberA1, sessionId);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('PASS_EXPIRED');
  });

  it('reports INSUFFICIENT_CREDITS with the activity override cost', async () => {
    const activityId = await seedActivity(TENANT_A, { creditCost: 10 });
    const sessionId = await seedSession(TENANT_A, activityId);
    await seedPass(TENANT_A, memberA1.actor.userId, { credits: 6 });

    const response = await bookRequest(memberA1, sessionId);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('INSUFFICIENT_CREDITS');
    expect(response.body.error.message).toBe('Necesitás 10 créditos y tenés 6');
  });

  it('reports INSUFFICIENT_CREDITS with the tenant class rate when the activity has no override', async () => {
    await seedTenantSettings(TENANT_A, { creditsPerClass: 10 });
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId);
    await seedPass(TENANT_A, memberA1.actor.userId, { credits: 6 });

    const response = await bookRequest(memberA1, sessionId);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('INSUFFICIENT_CREDITS');
    expect(response.body.error.message).toBe('Necesitás 10 créditos y tenés 6');
  });

  it('reports CREDIT_KIND_UNAVAILABLE when only the wrong family has a live pass', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId);
    await seedPass(TENANT_A, memberA1.actor.userId, { credits: 5, creditKind: 'personal' });

    const response = await bookRequest(memberA1, sessionId);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('CREDIT_KIND_UNAVAILABLE');
    expect(response.body.error.message).toContain('generales');
  });
});
