import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { ActivityModel } from '../../src/models/activity.js';
import { BookingModel } from '../../src/models/booking.js';
import { PassModel } from '../../src/models/pass.js';
import { ScheduledSessionModel } from '../../src/models/scheduled-session.js';
import { SessionPoolModel } from '../../src/models/session-pool.js';
import { UserModel } from '../../src/models/user.js';
import { WaitlistEntryModel } from '../../src/models/waitlist-entry.js';
import { createSession, writeHeaders, type TestSession } from '../helpers/session.js';
import {
  clearBookingData,
  seedActivity,
  seedBooking,
  seedPass,
  seedSession,
  seedWaitlistEntry,
  TENANT_A,
} from '../helpers/booking-fixtures.js';

const app = buildApp({ apiBasePath: '/api' });

let mongo: MongoMemoryServer;
let adminA: TestSession;
let memberA1: TestSession;
let memberA2: TestSession;
let waiter: TestSession;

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

  adminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f713',
    email: 'admin@tenant-a.test',
    name: 'Admin A',
    tenantId: TENANT_A,
    roles: ['admin'],
  });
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
  waiter = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f715',
    email: 'waiter@tenant-a.test',
    name: 'Waiter',
    tenantId: TENANT_A,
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

describe('DELETE /api/sessions/:id cascade', () => {
  it('cancels bookings, expires waiters, and zeroes the counter', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      capacity: 2,
      bookedCount: 2,
    });
    const bookingOne = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);
    const bookingTwo = await seedBooking(TENANT_A, sessionId, memberA2.actor.userId);
    const entryId = await seedWaitlistEntry(TENANT_A, sessionId, waiter.actor.userId);

    const response = await request(app)
      .delete(`/api/sessions/${sessionId}`)
      .set(writeHeaders(adminA));

    expect(response.status).toBe(204);
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(0);

    const bookings = await BookingModel.find({ sessionId }).lean();
    expect(bookings).toHaveLength(2);
    for (const booking of bookings) {
      expect(booking.status).toBe('cancelled');
      expect(booking.cancelledBy).toBe('session_cancelled');
    }
    expect(
      [bookingOne, bookingTwo].every((id) =>
        bookings.some((booking) => String(booking._id) === id),
      ),
    ).toBe(true);

    expect((await WaitlistEntryModel.findById(entryId).lean())?.status).toBe('expired');
  });

  it('is idempotent when cancelling an already cancelled session', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { status: 'cancelled' });

    const response = await request(app)
      .delete(`/api/sessions/${sessionId}`)
      .set(writeHeaders(adminA));

    expect(response.status).toBe(204);
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(0);
  });
});

describe('booking vs. session cancellation race', () => {
  it('cancels an in-flight booking and releases its reserved seat', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 5 });
    const passId = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 1 });

    const tenant = new Types.ObjectId(TENANT_A);
    const sessionObjectId = new Types.ObjectId(sessionId);
    const originalCreate = BookingModel.create.bind(BookingModel);

    // Force the race window: the seat has been reserved but the booking row
    // does not exist yet. The session is flipped to cancelled at the insert
    // boundary, while `bookedCount` is left untouched — so only the post-insert
    // status re-check can cancel the row and release the reservation.
    const createSpy = vi.spyOn(BookingModel, 'create').mockImplementationOnce((async (
      ...args: unknown[]
    ) => {
      await ScheduledSessionModel.updateOne(
        { _id: sessionObjectId, tenantId: tenant },
        { $set: { status: 'cancelled', cancelledAt: new Date() } },
      );
      return (originalCreate as unknown as (...inner: unknown[]) => Promise<unknown>)(...args);
    }) as unknown as typeof BookingModel.create);

    try {
      const response = await request(app)
        .post(`/api/sessions/${sessionId}/bookings`)
        .set(writeHeaders(memberA1));

      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe('SESSION_CANCELLED');
    } finally {
      createSpy.mockRestore();
    }

    const session = await ScheduledSessionModel.findById(sessionId).lean();
    expect(session?.status).toBe('cancelled');
    expect(session?.bookedCount).toBe(0);

    const bookings = await BookingModel.find({ sessionId }).lean();
    expect(bookings).toHaveLength(1);
    expect(bookings[0]?.status).toBe('cancelled');
    expect(bookings[0]?.cancelledBy).toBe('session_cancelled');

    // The failed in-flight booking must give its credit back.
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(1);
  });
});
