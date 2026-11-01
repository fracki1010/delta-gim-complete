import { MongoMemoryServer } from 'mongodb-memory-server';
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
let adminB: TestSession;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
  await Promise.all([
    ActivityModel.init(),
    ScheduledSessionModel.init(),
    SessionPoolModel.init(),
    BookingModel.init(),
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
  receptionA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f714',
    email: 'reception@tenant-a.test',
    name: 'Reception A',
    tenantId: TENANT_A,
    roles: ['reception'],
  });
  adminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f713',
    email: 'admin@tenant-a.test',
    name: 'Admin A',
    tenantId: TENANT_A,
    roles: ['admin'],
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
  adminB = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f722',
    email: 'admin@tenant-b.test',
    name: 'Admin B',
    tenantId: TENANT_B,
    roles: ['admin'],
  });
});

afterAll(async () => {
  await disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await clearBookingData();
  // Booking now requires a usable pass; give the acting member a generous one.
  await seedPass(TENANT_A, memberA1.actor.userId, { credits: 100 });
});

function bookRequest(session: TestSession, sessionId: string, body?: Record<string, unknown>) {
  const payload = request(app)
    .post(`/api/sessions/${sessionId}/bookings`)
    .set(writeHeaders(session));
  return body === undefined ? payload : payload.send(body);
}

function cancelRequest(session: TestSession, bookingId: string) {
  return request(app).delete(`/api/bookings/${bookingId}`).set(writeHeaders(session));
}

function bookOnBehalfRequest(session: TestSession, sessionId: string, userId: string) {
  return request(app)
    .post(`/api/sessions/${sessionId}/bookings/on-behalf`)
    .set(writeHeaders(session))
    .send({ userId });
}

describe('POST /api/sessions/:sessionId/bookings', () => {
  it('books the token actor and ignores a body-supplied userId', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 2 });

    const response = await bookRequest(memberA1, sessionId, {
      userId: memberA2.actor.userId,
    });

    expect(response.status).toBe(201);
    expect(response.body.booking).toMatchObject({
      tenantId: TENANT_A,
      sessionId,
      userId: memberA1.actor.userId,
      status: 'booked',
    });
    expect(response.body.booking.bookedAt).toBeTruthy();
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(1);
  });

  it('rejects a duplicate booking without increasing the counter', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 2 });

    await bookRequest(memberA1, sessionId);
    const duplicate = await bookRequest(memberA1, sessionId);

    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('ALREADY_BOOKED');
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(1);
    expect(await BookingModel.countDocuments({ sessionId })).toBe(1);
  });

  it('reactivates the same row when a cancelled member books again', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 2 });

    const first = await bookRequest(memberA1, sessionId);
    const bookingId = first.body.booking.id as string;
    await cancelRequest(memberA1, bookingId);

    const again = await bookRequest(memberA1, sessionId);

    expect(again.status).toBe(201);
    expect(again.body.booking.id).toBe(bookingId);
    expect(again.body.booking.status).toBe('booked');
    expect(again.body.booking).not.toHaveProperty('cancelledAt');
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(1);
    expect(await BookingModel.countDocuments({ sessionId })).toBe(1);
  });

  it('maps full, started, and cancelled sessions to precise errors', async () => {
    const activityId = await seedActivity(TENANT_A);
    const fullId = await seedSession(TENANT_A, activityId, { capacity: 1, bookedCount: 1 });
    const startedId = await seedSession(TENANT_A, activityId, { startAt: pastDate() });
    const cancelledId = await seedSession(TENANT_A, activityId, { status: 'cancelled' });

    const full = await bookRequest(memberA1, fullId);
    const started = await bookRequest(memberA1, startedId);
    const cancelled = await bookRequest(memberA1, cancelledId);

    expect(full.status).toBe(409);
    expect(full.body.error.code).toBe('SESSION_FULL');
    expect(started.status).toBe(409);
    expect(started.body.error.code).toBe('SESSION_STARTED');
    expect(cancelled.status).toBe(409);
    expect(cancelled.body.error.code).toBe('SESSION_CANCELLED');
  });

  it('does not enumerate a session owned by another tenant', async () => {
    const activityB = await seedActivity(TENANT_B);
    const sessionB = await seedSession(TENANT_B, activityB);

    const response = await bookRequest(memberA1, sessionB);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('SESSION_NOT_FOUND');
  });

  it('ignores a spoofed tenant header', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId);

    const response = await request(app)
      .post(`/api/sessions/${sessionId}/bookings`)
      .set(writeHeaders(memberA1))
      .set('x-tenant-id', TENANT_B);

    expect(response.status).toBe(201);
    expect(response.body.booking.tenantId).toBe(TENANT_A);
  });
});

describe('POST /api/sessions/:sessionId/bookings/on-behalf', () => {
  async function seedTargetMember(): Promise<void> {
    await seedUser(memberA2.actor.userId, {
      tenantId: TENANT_A,
      name: 'Member Two',
      email: 'member2@tenant-a.test',
    });
  }

  it('lets reception book a member and consumes that member credit', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 4 });
    await seedTargetMember();
    const passId = await seedPass(TENANT_A, memberA2.actor.userId, { credits: 3 });

    const response = await bookOnBehalfRequest(receptionA, sessionId, memberA2.actor.userId);

    expect(response.status).toBe(201);
    expect(response.body.booking).toMatchObject({
      tenantId: TENANT_A,
      sessionId,
      userId: memberA2.actor.userId,
      status: 'booked',
    });
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(1);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(2);
    // The acting staff user is never booked.
    expect(await BookingModel.countDocuments({ userId: receptionA.actor.userId })).toBe(0);
  });

  it('lets an admin book on behalf and forbids members', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 4 });
    await seedTargetMember();
    await seedPass(TENANT_A, memberA2.actor.userId, { credits: 2 });

    const forbidden = await bookOnBehalfRequest(memberA1, sessionId, memberA2.actor.userId);
    const admin = await bookOnBehalfRequest(adminA, sessionId, memberA2.actor.userId);

    expect(forbidden.status).toBe(403);
    expect(admin.status).toBe(201);
    expect(admin.body.booking.userId).toBe(memberA2.actor.userId);
  });

  it('rejects unknown and foreign-tenant targets without leaking existence', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 4 });
    await seedUser(memberB.actor.userId, {
      tenantId: TENANT_B,
      name: 'Member B',
      email: 'member@tenant-b.test',
    });

    const foreign = await bookOnBehalfRequest(receptionA, sessionId, memberB.actor.userId);
    const missing = await bookOnBehalfRequest(receptionA, sessionId, '64b7f0c2f1a2b3c4d5e6f799');

    expect(foreign.status).toBe(404);
    expect(foreign.body.error.code).toBe('USER_NOT_FOUND');
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('USER_NOT_FOUND');
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(0);
  });

  it('rejects a malformed target id at the edge', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 4 });

    const response = await bookOnBehalfRequest(receptionA, sessionId, 'not-an-object-id');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('fails with NO_ACTIVE_PASS and leaks no seat when the member has no pass', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 4 });
    await seedTargetMember();

    const response = await bookOnBehalfRequest(receptionA, sessionId, memberA2.actor.userId);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('NO_ACTIVE_PASS');
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(0);
    expect(await BookingModel.countDocuments({ sessionId })).toBe(0);
  });

  it('fails with SESSION_FULL and keeps the member credit intact', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 1, bookedCount: 1 });
    await seedTargetMember();
    const passId = await seedPass(TENANT_A, memberA2.actor.userId, { credits: 3 });

    const response = await bookOnBehalfRequest(receptionA, sessionId, memberA2.actor.userId);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('SESSION_FULL');
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(3);
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(1);
  });

  it('rejects a duplicate on-behalf booking for the same member', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 4 });
    await seedTargetMember();
    await seedPass(TENANT_A, memberA2.actor.userId, { credits: 3 });

    const first = await bookOnBehalfRequest(receptionA, sessionId, memberA2.actor.userId);
    const duplicate = await bookOnBehalfRequest(adminA, sessionId, memberA2.actor.userId);

    expect(first.status).toBe(201);
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('ALREADY_BOOKED');
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(1);
    expect(await BookingModel.countDocuments({ sessionId })).toBe(1);
  });

  it('maps started and cancelled sessions to precise errors', async () => {
    const activityId = await seedActivity(TENANT_A);
    const startedId = await seedSession(TENANT_A, activityId, { startAt: pastDate() });
    const cancelledId = await seedSession(TENANT_A, activityId, { status: 'cancelled' });
    await seedTargetMember();
    await seedPass(TENANT_A, memberA2.actor.userId, { credits: 3 });

    const started = await bookOnBehalfRequest(receptionA, startedId, memberA2.actor.userId);
    const cancelled = await bookOnBehalfRequest(receptionA, cancelledId, memberA2.actor.userId);

    expect(started.status).toBe(409);
    expect(started.body.error.code).toBe('SESSION_STARTED');
    expect(cancelled.status).toBe(409);
    expect(cancelled.body.error.code).toBe('SESSION_CANCELLED');
  });

  it('reactivates the same row when a cancelled member is booked again', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 4 });
    await seedTargetMember();
    await seedPass(TENANT_A, memberA2.actor.userId, { credits: 3 });
    const existingId = await seedBooking(TENANT_A, sessionId, memberA2.actor.userId, {
      status: 'cancelled',
    });

    const response = await bookOnBehalfRequest(receptionA, sessionId, memberA2.actor.userId);

    expect(response.status).toBe(201);
    expect(response.body.booking.id).toBe(existingId);
    expect(response.body.booking.status).toBe('booked');
    expect(await BookingModel.countDocuments({ sessionId })).toBe(1);
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(1);
  });
});

describe('GET /api/bookings/me', () => {
  it('is self-scoped, newest first, and filterable by status and range', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 10 });
    const sessionTwo = await seedSession(TENANT_A, activityId, {
      capacity: 10,
      startAt: futureDate(8),
    });
    const older = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId, {
      bookedAt: new Date(Date.now() - 2 * 3_600_000),
    });
    const newer = await seedBooking(TENANT_A, sessionTwo, memberA1.actor.userId, {
      status: 'cancelled',
      bookedAt: new Date(Date.now() - 3_600_000),
    });
    await seedBooking(TENANT_A, sessionId, memberA2.actor.userId, {});

    const all = await request(app).get('/api/bookings/me').set(readHeaders(memberA1));
    const cancelled = await request(app)
      .get('/api/bookings/me?status=cancelled')
      .set(readHeaders(memberA1));
    const ranged = await request(app)
      .get(
        `/api/bookings/me?from=${new Date(Date.now() - 3 * 3_600_000).toISOString()}` +
          `&to=${new Date(Date.now() - 90 * 60_000).toISOString()}`,
      )
      .set(readHeaders(memberA1));

    expect(all.status).toBe(200);
    expect(all.body.bookings.map((booking: { id: string }) => booking.id)).toEqual([newer, older]);
    expect(cancelled.body.bookings).toHaveLength(1);
    expect(cancelled.body.bookings[0].id).toBe(newer);
    expect(ranged.body.bookings.map((booking: { id: string }) => booking.id)).toEqual([older]);
  });

  it('clamps the page size to the 200 maximum and defaults to 50', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 10 });
    await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);

    const defaultPage = await request(app).get('/api/bookings/me').set(readHeaders(memberA1));
    const clamped = await request(app).get('/api/bookings/me?limit=500').set(readHeaders(memberA1));
    const invalid = await request(app).get('/api/bookings/me?limit=0').set(readHeaders(memberA1));

    expect(defaultPage.status).toBe(200);
    expect(defaultPage.body.nextCursor).toBeNull();
    expect(clamped.status).toBe(200);
    expect(clamped.body.bookings).toHaveLength(1);
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('pages older bookings through the `before` cursor', async () => {
    const activityId = await seedActivity(TENANT_A);
    const firstSession = await seedSession(TENANT_A, activityId, {
      capacity: 10,
      startAt: futureDate(7),
    });
    const secondSession = await seedSession(TENANT_A, activityId, {
      capacity: 10,
      startAt: futureDate(8),
    });
    const thirdSession = await seedSession(TENANT_A, activityId, {
      capacity: 10,
      startAt: futureDate(9),
    });
    const oldest = await seedBooking(TENANT_A, firstSession, memberA1.actor.userId, {
      bookedAt: new Date(Date.now() - 3 * 3_600_000),
    });
    const middle = await seedBooking(TENANT_A, secondSession, memberA1.actor.userId, {
      bookedAt: new Date(Date.now() - 2 * 3_600_000),
    });
    const newest = await seedBooking(TENANT_A, thirdSession, memberA1.actor.userId, {
      bookedAt: new Date(Date.now() - 3_600_000),
    });

    const firstPage = await request(app).get('/api/bookings/me?limit=2').set(readHeaders(memberA1));
    const secondPage = await request(app)
      .get(`/api/bookings/me?limit=2&before=${firstPage.body.nextCursor}`)
      .set(readHeaders(memberA1));

    expect(firstPage.status).toBe(200);
    expect(firstPage.body.bookings.map((booking: { id: string }) => booking.id)).toEqual([
      newest,
      middle,
    ]);
    expect(firstPage.body.nextCursor).toBe(middle);
    expect(secondPage.status).toBe(200);
    expect(secondPage.body.bookings.map((booking: { id: string }) => booking.id)).toEqual([oldest]);
    expect(secondPage.body.nextCursor).toBeNull();
  });

  it("rejects another member's booking id as a cursor", async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 10 });
    const foreign = await seedBooking(TENANT_A, sessionId, memberA2.actor.userId);

    const response = await request(app)
      .get(`/api/bookings/me?before=${foreign}`)
      .set(readHeaders(memberA1));

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_CURSOR');
  });
});

describe('DELETE /api/bookings/:id', () => {
  it('lets the owner cancel before the start and releases the seat', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { bookedCount: 1 });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);

    const response = await cancelRequest(memberA1, bookingId);

    expect(response.status).toBe(204);
    const stored = await BookingModel.findById(bookingId).lean();
    expect(stored?.status).toBe('cancelled');
    expect(stored?.cancelledBy).toBe('member');
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(0);
  });

  it('forbids a member from cancelling another member booking', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { bookedCount: 1 });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA2.actor.userId);

    const response = await cancelRequest(memberA1, bookingId);

    expect(response.status).toBe(403);
    expect((await BookingModel.findById(bookingId).lean())?.status).toBe('booked');
  });

  it('forbids coaches from cancelling and lets reception cancel on behalf', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { bookedCount: 1 });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);

    const coach = await cancelRequest(coachA, bookingId);
    const reception = await cancelRequest(receptionA, bookingId);

    expect(coach.status).toBe(403);
    expect(reception.status).toBe(204);
    expect((await BookingModel.findById(bookingId).lean())?.cancelledBy).toBe('staff');
  });

  it('rejects a member cancellation after the session started', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: pastDate(),
      bookedCount: 1,
      coachId: coachA.actor.userId,
    });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);

    const response = await cancelRequest(memberA1, bookingId);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('SESSION_STARTED');
    expect((await BookingModel.findById(bookingId).lean())?.status).toBe('booked');

    const staff = await cancelRequest(receptionA, bookingId);
    expect(staff.status).toBe(204);
  });

  it('does not enumerate a booking from another tenant', async () => {
    const activityB = await seedActivity(TENANT_B);
    const sessionB = await seedSession(TENANT_B, activityB, { bookedCount: 1 });
    const bookingB = await seedBooking(TENANT_B, sessionB, memberB.actor.userId);

    const response = await cancelRequest(memberA1, bookingB);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('BOOKING_NOT_FOUND');
  });

  it('rejects a second cancellation of the same booking', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { bookedCount: 1 });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);

    await cancelRequest(memberA1, bookingId);
    const again = await cancelRequest(memberA1, bookingId);

    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('BOOKING_NOT_BOOKED');
  });
});

describe('GET /api/sessions/:id/bookings', () => {
  it('returns the active roster to staff and excludes cancelled rows', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 5, bookedCount: 2 });
    const active = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);
    await seedBooking(TENANT_A, sessionId, memberA2.actor.userId, { status: 'cancelled' });

    const roster = await request(app)
      .get(`/api/sessions/${sessionId}/bookings`)
      .set(readHeaders(receptionA));
    const forbidden = await request(app)
      .get(`/api/sessions/${sessionId}/bookings`)
      .set(readHeaders(memberA1));

    expect(roster.status).toBe(200);
    expect(roster.body.bookings.map((booking: { id: string }) => booking.id)).toEqual([active]);
    expect(forbidden.status).toBe(403);
  });

  it('includes member identity in roster order', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 5, bookedCount: 2 });
    const first = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);
    const second = await seedBooking(TENANT_A, sessionId, memberA2.actor.userId);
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
      .get(`/api/sessions/${sessionId}/bookings`)
      .set(readHeaders(receptionA));

    expect(roster.status).toBe(200);
    expect(roster.body.bookings.map((booking: { id: string }) => booking.id)).toEqual([
      first,
      second,
    ]);
    expect(roster.body.bookings.map((booking: { member: unknown }) => booking.member)).toEqual([
      { id: memberA1.actor.userId, name: 'Member One', email: 'member1@tenant-a.test' },
      { id: memberA2.actor.userId, name: 'Member Two', email: 'member2@tenant-a.test' },
    ]);
  });

  it('keeps unresolved and foreign-tenant members null', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 5, bookedCount: 2 });
    await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);
    await seedBooking(TENANT_A, sessionId, memberB.actor.userId);
    await seedUser(memberB.actor.userId, {
      tenantId: TENANT_B,
      name: 'Foreign Member',
      email: 'member@tenant-b.test',
    });

    const roster = await request(app)
      .get(`/api/sessions/${sessionId}/bookings`)
      .set(readHeaders(receptionA));

    expect(roster.status).toBe(200);
    expect(roster.body.bookings.map((booking: { member: unknown }) => booking.member)).toEqual([
      null,
      null,
    ]);
    expect(JSON.stringify(roster.body)).not.toContain('Foreign Member');
  });

  it('does not enumerate another tenant session roster', async () => {
    const activityB = await seedActivity(TENANT_B);
    const sessionB = await seedSession(TENANT_B, activityB);

    const response = await request(app)
      .get(`/api/sessions/${sessionB}/bookings`)
      .set(readHeaders(receptionA));

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('SESSION_NOT_FOUND');
  });

  it('scopes a coach roster read to their own sessions', async () => {
    const activityId = await seedActivity(TENANT_A);
    const ownSession = await seedSession(TENANT_A, activityId, {
      coachId: coachA.actor.userId,
      startAt: futureDate(7),
    });
    const otherSession = await seedSession(TENANT_A, activityId, {
      coachId: '64b7f0c2f1a2b3c4d5e6f799',
      startAt: futureDate(8),
    });

    const own = await request(app)
      .get(`/api/sessions/${ownSession}/bookings`)
      .set(readHeaders(coachA));
    const other = await request(app)
      .get(`/api/sessions/${otherSession}/bookings`)
      .set(readHeaders(coachA));
    const reception = await request(app)
      .get(`/api/sessions/${otherSession}/bookings`)
      .set(readHeaders(receptionA));

    expect(own.status).toBe(200);
    expect(other.status).toBe(403);
    expect(other.body.error.code).toBe('FORBIDDEN');
    expect(reception.status).toBe(200);
  });
});

describe('PATCH /api/sessions/:sessionId/bookings/:bookingId/attendance', () => {
  it('rejects attendance before the start', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: futureDate(),
      coachId: coachA.actor.userId,
    });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);

    const response = await request(app)
      .patch(`/api/sessions/${sessionId}/bookings/${bookingId}/attendance`)
      .set(writeHeaders(coachA))
      .send({ status: 'attended' });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('SESSION_NOT_STARTED');
    expect(response.body.error.message).toBe('La clase todavía no empezó.');
  });

  it('rejects attendance before the start and leaves the booking booked', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: new Date(Date.now() + 20 * 60_000),
      bookedCount: 1,
      coachId: coachA.actor.userId,
    });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);

    const response = await request(app)
      .patch(`/api/sessions/${sessionId}/bookings/${bookingId}/attendance`)
      .set(writeHeaders(coachA))
      .send({ status: 'attended' });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('SESSION_NOT_STARTED');
    expect((await BookingModel.findById(bookingId).lean())?.status).toBe('booked');
  });

  it('accepts attendance at or after the start', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: new Date(Date.now() - 1_000),
      bookedCount: 1,
      coachId: coachA.actor.userId,
    });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);

    const response = await request(app)
      .patch(`/api/sessions/${sessionId}/bookings/${bookingId}/attendance`)
      .set(writeHeaders(coachA))
      .send({ status: 'attended' });

    expect(response.status).toBe(200);
    expect(response.body.booking.status).toBe('attended');
    expect(response.body.booking.attendedAt).toBeTruthy();
  });

  it('accepts attendance inside the grace after the end', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: new Date(Date.now() - 120 * 60_000),
      endAt: new Date(Date.now() - 60 * 60_000),
      bookedCount: 1,
      coachId: coachA.actor.userId,
    });
    await seedTenantSettings(TENANT_A, { checkInGraceMinutes: 120 });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);

    const response = await request(app)
      .patch(`/api/sessions/${sessionId}/bookings/${bookingId}/attendance`)
      .set(writeHeaders(coachA))
      .send({ status: 'attended' });

    expect(response.status).toBe(200);
    expect(response.body.booking.status).toBe('attended');
  });

  it('rejects attendance after the end plus the grace', async () => {
    const activityId = await seedActivity(TENANT_A);
    // End two hours ago; the default grace is 60 minutes, so check-in is closed.
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: new Date(Date.now() - 180 * 60_000),
      endAt: new Date(Date.now() - 120 * 60_000),
      bookedCount: 1,
      coachId: coachA.actor.userId,
    });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);

    const response = await request(app)
      .patch(`/api/sessions/${sessionId}/bookings/${bookingId}/attendance`)
      .set(writeHeaders(coachA))
      .send({ status: 'attended' });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('CHECK_IN_CLOSED');
    expect(response.body.error.message).toBe('El check-in ya cerró.');
    expect((await BookingModel.findById(bookingId).lean())?.status).toBe('booked');
  });

  it('closes at the end when the grace is zero', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: new Date(Date.now() - 120 * 60_000),
      endAt: new Date(Date.now() - 60 * 60_000),
      bookedCount: 1,
      coachId: coachA.actor.userId,
    });
    await seedTenantSettings(TENANT_A, { checkInGraceMinutes: 0 });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);

    const response = await request(app)
      .patch(`/api/sessions/${sessionId}/bookings/${bookingId}/attendance`)
      .set(writeHeaders(coachA))
      .send({ status: 'attended' });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('CHECK_IN_CLOSED');
  });

  it('reads the grace from the session tenant', async () => {
    const activityA = await seedActivity(TENANT_A);
    const activityB = await seedActivity(TENANT_B);
    const endedSession = {
      startAt: new Date(Date.now() - 120 * 60_000),
      endAt: new Date(Date.now() - 60 * 60_000),
      bookedCount: 1,
    };
    const sessionA = await seedSession(TENANT_A, activityA, {
      ...endedSession,
      coachId: coachA.actor.userId,
    });
    const sessionB = await seedSession(TENANT_B, activityB, endedSession);
    await seedTenantSettings(TENANT_A, { checkInGraceMinutes: 120 });
    await seedTenantSettings(TENANT_B, { checkInGraceMinutes: 0 });
    const bookingA = await seedBooking(TENANT_A, sessionA, memberA1.actor.userId);
    const bookingB = await seedBooking(TENANT_B, sessionB, memberB.actor.userId);

    const insideGrace = await request(app)
      .patch(`/api/sessions/${sessionA}/bookings/${bookingA}/attendance`)
      .set(writeHeaders(coachA))
      .send({ status: 'attended' });
    const outsideGrace = await request(app)
      .patch(`/api/sessions/${sessionB}/bookings/${bookingB}/attendance`)
      .set(writeHeaders(adminB))
      .send({ status: 'attended' });

    expect(insideGrace.status).toBe(200);
    expect(outsideGrace.status).toBe(409);
    expect(outsideGrace.body.error.code).toBe('CHECK_IN_CLOSED');
  });

  it('lets a coach mark attendance once the session started', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: pastDate(),
      bookedCount: 1,
      coachId: coachA.actor.userId,
    });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);

    const response = await request(app)
      .patch(`/api/sessions/${sessionId}/bookings/${bookingId}/attendance`)
      .set(writeHeaders(coachA))
      .send({ status: 'attended' });
    const again = await request(app)
      .patch(`/api/sessions/${sessionId}/bookings/${bookingId}/attendance`)
      .set(writeHeaders(coachA))
      .send({ status: 'no_show' });

    expect(response.status).toBe(200);
    expect(response.body.booking).toMatchObject({ status: 'attended' });
    expect(response.body.booking.attendedAt).toBeTruthy();
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('BOOKING_NOT_BOOKED');
  });

  it('forbids members and rejects unknown statuses', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: pastDate(),
      bookedCount: 1,
      coachId: coachA.actor.userId,
    });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);

    const forbidden = await request(app)
      .patch(`/api/sessions/${sessionId}/bookings/${bookingId}/attendance`)
      .set(writeHeaders(memberA1))
      .send({ status: 'attended' });
    const invalid = await request(app)
      .patch(`/api/sessions/${sessionId}/bookings/${bookingId}/attendance`)
      .set(writeHeaders(coachA))
      .send({ status: 'maybe' });

    expect(forbidden.status).toBe(403);
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it("forbids a coach from marking another coach's session", async () => {
    const activityId = await seedActivity(TENANT_A);
    const otherSession = await seedSession(TENANT_A, activityId, {
      startAt: pastDate(),
      bookedCount: 1,
      coachId: '64b7f0c2f1a2b3c4d5e6f799',
    });
    const bookingId = await seedBooking(TENANT_A, otherSession, memberA1.actor.userId);

    const response = await request(app)
      .patch(`/api/sessions/${otherSession}/bookings/${bookingId}/attendance`)
      .set(writeHeaders(coachA))
      .send({ status: 'attended' });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
    expect((await BookingModel.findById(bookingId).lean())?.status).toBe('booked');
  });

  it('keeps reception and admin tenant-wide for attendance', async () => {
    const activityId = await seedActivity(TENANT_A);
    const receptionSession = await seedSession(TENANT_A, activityId, {
      startAt: pastDate(),
      bookedCount: 1,
      coachId: '64b7f0c2f1a2b3c4d5e6f799',
    });
    const adminSession = await seedSession(TENANT_A, activityId, {
      startAt: new Date(Date.now() - 30 * 60_000),
      bookedCount: 1,
      coachId: '64b7f0c2f1a2b3c4d5e6f799',
    });
    const receptionBooking = await seedBooking(TENANT_A, receptionSession, memberA1.actor.userId);
    const adminBooking = await seedBooking(TENANT_A, adminSession, memberA1.actor.userId);

    const reception = await request(app)
      .patch(`/api/sessions/${receptionSession}/bookings/${receptionBooking}/attendance`)
      .set(writeHeaders(receptionA))
      .send({ status: 'attended' });
    const admin = await request(app)
      .patch(`/api/sessions/${adminSession}/bookings/${adminBooking}/attendance`)
      .set(writeHeaders(adminA))
      .send({ status: 'attended' });

    expect(reception.status).toBe(200);
    expect(admin.status).toBe(200);
  });
});
