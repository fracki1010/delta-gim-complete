import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { ActivityModel } from '../../src/models/activity.js';
import { BookingModel } from '../../src/models/booking.js';
import { ScheduledSessionModel } from '../../src/models/scheduled-session.js';
import { SessionPoolModel } from '../../src/models/session-pool.js';
import { UserModel } from '../../src/models/user.js';
import { WaitlistEntryModel } from '../../src/models/waitlist-entry.js';
import { createSession, writeHeaders, type TestSession } from '../helpers/session.js';
import {
  clearBookingData,
  futureDate,
  seedActivity,
  seedBooking,
  seedPass,
  seedSession,
  seedWaitlistEntry,
  TENANT_A,
} from '../helpers/booking-fixtures.js';

const app = buildApp({ apiBasePath: '/api' });

let mongo: MongoMemoryServer;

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
});

afterAll(async () => {
  await disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await clearBookingData();
});

async function makeMember(label: string): Promise<TestSession> {
  const userId = new Types.ObjectId().toString();
  const session = await createSession({
    userId,
    email: `${label}@tenant-a.test`,
    name: label,
    tenantId: TENANT_A,
    roles: ['member'],
  });
  // Every booker needs a bundle; concurrent consumption is the point of the suite.
  await seedPass(TENANT_A, userId, { credits: 100 });
  return session;
}

function bookRequest(session: TestSession, sessionId: string) {
  return request(app).post(`/api/sessions/${sessionId}/bookings`).set(writeHeaders(session));
}

function cancelRequest(session: TestSession, bookingId: string) {
  return request(app).delete(`/api/bookings/${bookingId}`).set(writeHeaders(session));
}

describe('capacity concurrency', () => {
  it('never oversells: 20 concurrent members against 5 seats', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 5 });
    const members = await Promise.all(
      Array.from({ length: 20 }, (_, index) => makeMember(`concurrent-${index}`)),
    );

    const responses = await Promise.all(members.map((member) => bookRequest(member, sessionId)));

    const created = responses.filter((response) => response.status === 201);
    const full = responses.filter((response) => response.status === 409);

    expect(created).toHaveLength(5);
    expect(full).toHaveLength(15);
    expect(full.every((response) => response.body.error.code === 'SESSION_FULL')).toBe(true);

    const session = await ScheduledSessionModel.findById(sessionId).lean();
    expect(session?.bookedCount).toBe(5);

    const bookings = await BookingModel.find({ sessionId }).lean();
    expect(bookings).toHaveLength(5);
    expect(new Set(bookings.map((booking) => String(booking.userId))).size).toBe(5);
  });

  it('never leaks a seat when the same member fires concurrent bookings', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 5 });
    const member = await makeMember('single-member-race');

    const responses = await Promise.all(
      Array.from({ length: 5 }, () => bookRequest(member, sessionId)),
    );

    expect(responses.filter((response) => response.status === 201)).toHaveLength(1);
    expect(
      responses
        .filter((response) => response.status === 409)
        .every((response) => response.body.error.code === 'ALREADY_BOOKED'),
    ).toBe(true);

    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(1);
    expect(await BookingModel.countDocuments({ sessionId })).toBe(1);
  });

  it('promotes distinct waiters under concurrent cancellations', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: futureDate(),
      capacity: 2,
      bookedCount: 2,
    });
    const bookerOne = await makeMember('cancel-one');
    const bookerTwo = await makeMember('cancel-two');
    const waiterOne = await makeMember('waiter-one');
    const waiterTwo = await makeMember('waiter-two');

    const bookingOne = await seedBooking(TENANT_A, sessionId, bookerOne.actor.userId);
    const bookingTwo = await seedBooking(TENANT_A, sessionId, bookerTwo.actor.userId);
    const entryOne = await seedWaitlistEntry(TENANT_A, sessionId, waiterOne.actor.userId, {
      joinedAt: new Date(Date.now() - 60_000),
    });
    const entryTwo = await seedWaitlistEntry(TENANT_A, sessionId, waiterTwo.actor.userId, {
      joinedAt: new Date(Date.now() - 30_000),
    });

    const [first, second] = await Promise.all([
      cancelRequest(bookerOne, bookingOne),
      cancelRequest(bookerTwo, bookingTwo),
    ]);

    expect(first.status).toBe(204);
    expect(second.status).toBe(204);
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(2);

    const promotedOne = await BookingModel.findOne({
      sessionId,
      userId: waiterOne.actor.userId,
      status: 'booked',
    }).lean();
    const promotedTwo = await BookingModel.findOne({
      sessionId,
      userId: waiterTwo.actor.userId,
      status: 'booked',
    }).lean();

    expect(promotedOne).not.toBeNull();
    expect(promotedTwo).not.toBeNull();
    expect(await BookingModel.countDocuments({ sessionId })).toBe(4);

    expect((await WaitlistEntryModel.findById(entryOne).lean())?.status).toBe('promoted');
    expect((await WaitlistEntryModel.findById(entryTwo).lean())?.status).toBe('promoted');
  });

  it('keeps one waiting entry when the same member joins concurrently', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 1, bookedCount: 1 });
    const member = await makeMember('waitlist-race');

    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app).post(`/api/sessions/${sessionId}/waitlist`).set(writeHeaders(member)),
      ),
    );

    expect(responses.filter((response) => response.status === 201)).toHaveLength(1);
    expect(
      responses
        .filter((response) => response.status !== 201)
        .every((response) => response.body.error.code === 'ALREADY_WAITLISTED'),
    ).toBe(true);
    expect(await WaitlistEntryModel.countDocuments({ sessionId, status: 'waiting' })).toBe(1);
  });
});
