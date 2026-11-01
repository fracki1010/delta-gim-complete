import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { connect, disconnect } from '../../src/lib/db.js';
import { ActivityModel } from '../../src/models/activity.js';
import { BookingModel } from '../../src/models/booking.js';
import { PassModel } from '../../src/models/pass.js';
import { ScheduledSessionModel } from '../../src/models/scheduled-session.js';
import { SessionPoolModel } from '../../src/models/session-pool.js';
import { UserModel } from '../../src/models/user.js';
import { WaitlistEntryModel } from '../../src/models/waitlist-entry.js';
import { createBookingService } from '../../src/modules/bookings/bookings.service.js';
import { createPassService } from '../../src/modules/passes/passes.service.js';
import { createSessionService } from '../../src/modules/sessions/sessions.service.js';
import { createSession, type TestSession } from '../helpers/session.js';
import {
  clearBookingData,
  futureDate,
  seedActivity,
  seedPass,
  seedSession,
  TENANT_A,
} from '../helpers/booking-fixtures.js';

let mongo: MongoMemoryServer;
let memberA1: TestSession;
let memberA2: TestSession;
let memberB1: TestSession;
let memberB2: TestSession;

const bookingService = createBookingService();
const sessionService = createSessionService({ passService: createPassService() });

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
    userId: '64b7f0c2f1a2b3c4d5e6f751',
    email: 'a1@tenant-a.test',
    name: 'Member A1',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  memberA2 = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f752',
    email: 'a2@tenant-a.test',
    name: 'Member A2',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  memberB1 = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f753',
    email: 'b1@tenant-a.test',
    name: 'Member B1',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  memberB2 = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f754',
    email: 'b2@tenant-a.test',
    name: 'Member B2',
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

async function poolFor(startAt: Date) {
  return SessionPoolModel.findOne({
    tenantId: new Types.ObjectId(TENANT_A),
    startsAt: startAt,
  }).lean();
}

describe('idempotent seat release', () => {
  it('releases the pool seat exactly once under a double cancel', async () => {
    const activityId = await seedActivity(TENANT_A);
    const startAt = futureDate(7);
    const sessionId = await seedSession(TENANT_A, activityId, { startAt, capacity: 1 });
    const passId = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 2 });

    const booking = await bookingService.book(TENANT_A, memberA1.actor.userId, sessionId);
    expect(await poolFor(startAt)).toMatchObject({ bookedCount: 1 });

    const results = await Promise.allSettled([
      bookingService.cancel(TENANT_A, memberA1.actor.userId, ['member'], booking.id),
      bookingService.cancel(TENANT_A, memberA1.actor.userId, ['member'], booking.id),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);

    expect(await poolFor(startAt)).toMatchObject({ bookedCount: 0 });
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(0);

    const stored = await BookingModel.findById(booking.id).lean();
    expect(stored?.status).toBe('cancelled');
    expect(stored?.seatReleasedAt).toBeInstanceOf(Date);
    expect(stored?.creditRefundedAt).toBeInstanceOf(Date);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(2);
  });

  it('does not release a sibling seat twice when the cascade races a member cancel', async () => {
    const activityA = await seedActivity(TENANT_A);
    const activityB = await seedActivity(TENANT_A);
    const startAt = futureDate(7);
    const sessionA = await seedSession(TENANT_A, activityA, { startAt, capacity: 2 });
    const sessionB = await seedSession(TENANT_A, activityB, { startAt, capacity: 2 });
    const passA1 = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 2 });
    const passA2 = await seedPass(TENANT_A, memberA2.actor.userId, { credits: 2 });
    await seedPass(TENANT_A, memberB1.actor.userId, { credits: 2 });
    await seedPass(TENANT_A, memberB2.actor.userId, { credits: 2 });

    const bookingA1 = await bookingService.book(TENANT_A, memberA1.actor.userId, sessionA);
    await bookingService.book(TENANT_A, memberA2.actor.userId, sessionA);
    await bookingService.book(TENANT_A, memberB1.actor.userId, sessionB);
    await bookingService.book(TENANT_A, memberB2.actor.userId, sessionB);

    expect(await poolFor(startAt)).toMatchObject({ capacity: 4, bookedCount: 4 });

    const originalUpdateMany = BookingModel.updateMany.bind(BookingModel);
    // The session cancellation snapshots its two bookings, then a member
    // cancellation of one of them lands before the cascade releases seats.
    const spy = vi.spyOn(BookingModel, 'updateMany').mockImplementationOnce((async (
      ...args: unknown[]
    ) => {
      await bookingService.cancel(TENANT_A, memberA1.actor.userId, ['member'], bookingA1.id);
      return (originalUpdateMany as unknown as (...inner: unknown[]) => Promise<unknown>)(...args);
    }) as unknown as typeof BookingModel.updateMany);

    try {
      await expect(sessionService.remove(TENANT_A, sessionA)).resolves.toBe(true);
    } finally {
      spy.mockRestore();
    }

    // The two seats of session B are still held; only session A's second seat
    // is released by the cascade because the first one was already released by
    // the member cancellation.
    expect(await poolFor(startAt)).toMatchObject({ capacity: 2, bookedCount: 2 });
    expect((await ScheduledSessionModel.findById(sessionA).lean())?.bookedCount).toBe(0);
    expect((await ScheduledSessionModel.findById(sessionB).lean())?.bookedCount).toBe(2);
    expect((await PassModel.findById(passA1).lean())?.remaining).toBe(2);
    expect((await PassModel.findById(passA2).lean())?.remaining).toBe(2);
  });
});
