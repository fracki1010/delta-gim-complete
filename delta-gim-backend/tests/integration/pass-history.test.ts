import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { ActivityModel } from '../../src/models/activity.js';
import { BookingModel } from '../../src/models/booking.js';
import { PassModel } from '../../src/models/pass.js';
import { ScheduledSessionModel } from '../../src/models/scheduled-session.js';
import { UserModel } from '../../src/models/user.js';
import { createSession, readHeaders, writeHeaders, type TestSession } from '../helpers/session.js';
import {
  clearBookingData,
  futureDate,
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
    userId: '64b7f0c2f1a2b3c4d5e6f911',
    email: 'member1@tenant-a.test',
    name: 'Member One',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  memberA2 = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f912',
    email: 'member2@tenant-a.test',
    name: 'Member Two',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  receptionA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f913',
    email: 'reception@tenant-a.test',
    name: 'Reception A',
    tenantId: TENANT_A,
    roles: ['reception'],
  });
  adminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f914',
    email: 'admin@tenant-a.test',
    name: 'Admin A',
    tenantId: TENANT_A,
    roles: ['admin'],
  });
  coachA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f915',
    email: 'coach@tenant-a.test',
    name: 'Coach A',
    tenantId: TENANT_A,
    roles: ['coach'],
  });
  memberB = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f921',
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

function myHistory(session: TestSession, query = '') {
  return request(app).get(`/api/passes/me/history${query}`).set(readHeaders(session));
}

function userHistory(session: TestSession, userId: string, query = '') {
  return request(app).get(`/api/passes/user/${userId}/history${query}`).set(readHeaders(session));
}

function bookRequest(session: TestSession, sessionId: string) {
  return request(app).post(`/api/sessions/${sessionId}/bookings`).set(writeHeaders(session));
}

function cancelRequest(session: TestSession, bookingId: string) {
  return request(app).delete(`/api/bookings/${bookingId}`).set(writeHeaders(session));
}

interface Movement {
  id: string;
  type: 'grant' | 'consume' | 'refund';
  at: string;
  credits: number;
  passId?: string;
  expiresAt?: string;
  bookingId?: string;
  sessionId?: string;
  activityName?: string | null;
  startsAt?: string | null;
  status?: string;
}

describe('GET /api/passes/me/history', () => {
  it('shows the grant for a member bundle', async () => {
    const passId = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 5 });

    const response = await myHistory(memberA1);

    expect(response.status).toBe(200);
    expect(response.body.movements).toHaveLength(1);
    const [grant] = response.body.movements as Movement[];
    expect(grant).toMatchObject({
      type: 'grant',
      credits: 5,
      passId,
    });
    expect(Date.parse(grant!.at)).not.toBeNaN();
    expect(grant!.expiresAt).toBeTruthy();
  });

  it('records a consume movement after the member books a class', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      capacity: 2,
      startAt: futureDate(3),
    });
    await seedPass(TENANT_A, memberA1.actor.userId, { credits: 2 });

    const booked = await bookRequest(memberA1, sessionId);
    expect(booked.status).toBe(201);

    const response = await myHistory(memberA1);
    const consume = (response.body.movements as Movement[]).find(
      (movement) => movement.type === 'consume',
    );

    expect(consume).toMatchObject({
      type: 'consume',
      credits: 1,
      bookingId: booked.body.booking.id,
      sessionId,
      activityName: 'CrossFit',
      status: 'booked',
    });
    expect(Date.parse(consume!.startsAt!)).not.toBeNaN();
  });

  it('records a refund movement after the member cancels', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 2 });
    await seedPass(TENANT_A, memberA1.actor.userId, { credits: 1 });

    const booked = await bookRequest(memberA1, sessionId);
    const bookingId = booked.body.booking.id as string;
    const cancelled = await cancelRequest(memberA1, bookingId);
    expect(cancelled.status).toBe(204);

    const response = await myHistory(memberA1);
    const movements = response.body.movements as Movement[];
    const refund = movements.find((movement) => movement.type === 'refund');
    const consume = movements.find((movement) => movement.type === 'consume');

    expect(refund).toMatchObject({
      type: 'refund',
      credits: 1,
      bookingId,
      sessionId,
      activityName: 'CrossFit',
      status: 'cancelled',
    });
    expect(consume).toMatchObject({ type: 'consume', bookingId });
  });

  it('records the resolved multi-credit cost on consume and refund rows', async () => {
    const activityId = await seedActivity(TENANT_A, { creditCost: 2 });
    const sessionId = await seedSession(TENANT_A, activityId, {
      capacity: 2,
      startAt: futureDate(3),
    });
    await seedPass(TENANT_A, memberA1.actor.userId, { credits: 4 });

    const booked = await bookRequest(memberA1, sessionId);
    expect(booked.status).toBe(201);
    const bookingId = booked.body.booking.id as string;

    const consumed = await myHistory(memberA1);
    expect(
      (consumed.body.movements as Movement[]).find((movement) => movement.type === 'consume'),
    ).toMatchObject({ credits: 2, bookingId });

    await cancelRequest(memberA1, bookingId);

    const afterCancel = await myHistory(memberA1);
    expect(
      (afterCancel.body.movements as Movement[]).find((movement) => movement.type === 'refund'),
    ).toMatchObject({ credits: 2, bookingId });
  });

  it('returns the newest movement first', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 2 });
    await seedPass(TENANT_A, memberA1.actor.userId, { credits: 1 });

    const booked = await bookRequest(memberA1, sessionId);
    const bookingId = booked.body.booking.id as string;
    await cancelRequest(memberA1, bookingId);

    const response = await myHistory(memberA1);
    const movements = response.body.movements as Movement[];

    expect(movements.map((movement) => movement.type)).toEqual(['refund', 'consume', 'grant']);
    expect(movements[0]!.type).toBe('refund');
  });

  it('never leaks another tenant history', async () => {
    await seedPass(TENANT_A, memberA1.actor.userId, { credits: 2 });
    await seedPass(TENANT_B, memberA1.actor.userId, { credits: 99 });

    const response = await myHistory(memberA1);

    expect(response.status).toBe(200);
    expect(response.body.movements).toHaveLength(1);
    expect((response.body.movements as Movement[])[0]!.credits).toBe(2);
  });

  it('validates the optional limit', async () => {
    await seedPass(TENANT_A, memberA1.actor.userId, { credits: 2 });

    const capped = await myHistory(memberA1, '?limit=1');
    const zero = await myHistory(memberA1, '?limit=0');
    const tooHigh = await myHistory(memberA1, '?limit=101');
    const notANumber = await myHistory(memberA1, '?limit=abc');

    expect(capped.status).toBe(200);
    expect(capped.body.movements).toHaveLength(1);
    expect(zero.status).toBe(400);
    expect(zero.body.error.code).toBe('VALIDATION_ERROR');
    expect(tooHigh.status).toBe(400);
    expect(notANumber.status).toBe(400);
  });
});

describe('GET /api/passes/user/:userId/history', () => {
  it('lets reception and admin read a member history', async () => {
    const passId = await seedPass(TENANT_A, memberA2.actor.userId, { credits: 4 });

    const reception = await userHistory(receptionA, memberA2.actor.userId);
    const admin = await userHistory(adminA, memberA2.actor.userId);

    expect(reception.status).toBe(200);
    expect(reception.body.movements).toHaveLength(1);
    expect((reception.body.movements as Movement[])[0]).toMatchObject({
      type: 'grant',
      passId,
      credits: 4,
    });
    expect(admin.status).toBe(200);
  });

  it('forbids members and coaches from reading another member history', async () => {
    await seedPass(TENANT_A, memberA2.actor.userId, { credits: 4 });

    const member = await userHistory(memberA1, memberA2.actor.userId);
    const coach = await userHistory(coachA, memberA2.actor.userId);

    expect(member.status).toBe(403);
    expect(coach.status).toBe(403);
  });

  it('does not enumerate a member of another tenant', async () => {
    await seedPass(TENANT_B, memberB.actor.userId, { credits: 5 });

    const response = await userHistory(receptionA, memberB.actor.userId);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('MEMBER_NOT_FOUND');
  });

  it('returns an empty timeline for a member without passes', async () => {
    const response = await userHistory(receptionA, memberA2.actor.userId);

    expect(response.status).toBe(200);
    expect(response.body.movements).toEqual([]);
  });
});
