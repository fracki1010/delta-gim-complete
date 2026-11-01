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
import { refundBookingCredit } from '../../src/modules/bookings/credit.js';
import { createPassService } from '../../src/modules/passes/passes.service.js';
import { createSession, type TestSession } from '../helpers/session.js';
import {
  clearBookingData,
  futureDate,
  seedActivity,
  seedBooking,
  seedPass,
  seedSession,
  TENANT_A,
} from '../helpers/booking-fixtures.js';

let mongo: MongoMemoryServer;
let member: TestSession;

const service = createBookingService();
const passService = createPassService();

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

  member = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f741',
    email: 'member@tenant-a.test',
    name: 'Member A',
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

function tenantObjectId(): Types.ObjectId {
  return new Types.ObjectId(TENANT_A);
}

describe('seat failure compensation', () => {
  it('refunds the consumed credit and reclaims the pool seat when the seat write throws', async () => {
    const activityId = await seedActivity(TENANT_A);
    const startAt = futureDate(7);
    const sessionId = await seedSession(TENANT_A, activityId, { startAt, capacity: 3 });
    const passId = await seedPass(TENANT_A, member.actor.userId, { credits: 2 });

    // A real `findOneAndUpdate` returns a query, so the failure must throw
    // synchronously (before the service calls `.lean()`).
    const spy = vi.spyOn(ScheduledSessionModel, 'findOneAndUpdate').mockImplementationOnce((() => {
      throw new Error('session counter write failed');
    }) as unknown as typeof ScheduledSessionModel.findOneAndUpdate);

    try {
      await expect(service.book(TENANT_A, member.actor.userId, sessionId)).rejects.toThrow(
        'session counter write failed',
      );
    } finally {
      spy.mockRestore();
    }

    // The credit was returned exactly once: the member ends where they started.
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(2);
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(0);
    expect(
      await SessionPoolModel.findOne({ tenantId: tenantObjectId(), startsAt: startAt }).lean(),
    ).toMatchObject({ bookedCount: 0 });
    expect(await BookingModel.countDocuments({ sessionId })).toBe(0);
  });

  it('still refunds when the seat release fails during cancellation', async () => {
    const activityId = await seedActivity(TENANT_A);
    const startAt = futureDate(7);
    const sessionId = await seedSession(TENANT_A, activityId, { startAt, capacity: 2 });
    const passId = await seedPass(TENANT_A, member.actor.userId, { credits: 2 });

    const booking = await service.book(TENANT_A, member.actor.userId, sessionId);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(1);

    // The pool decrement explodes after the booking has already transitioned.
    const spy = vi.spyOn(SessionPoolModel, 'updateOne').mockImplementationOnce((async () => {
      throw new Error('pool write failed');
    }) as unknown as typeof SessionPoolModel.updateOne);

    try {
      await expect(
        service.cancel(TENANT_A, member.actor.userId, ['member'], booking.id),
      ).resolves.toBeUndefined();
    } finally {
      spy.mockRestore();
    }

    // The refund ran even though the seat release failed.
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(2);
    const stored = await BookingModel.findById(booking.id).lean();
    expect(stored?.status).toBe('cancelled');
    expect(stored?.creditRefundedAt).toBeInstanceOf(Date);
    // The failed release stays retryable instead of claiming a seat release
    // that never happened.
    expect(stored?.seatReleasedAt).toBeUndefined();
  });
});

describe('refund claim', () => {
  it('records the refund marker only after the pass update succeeds and stays retryable', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { startAt: futureDate(7) });
    const passId = await seedPass(TENANT_A, member.actor.userId, { credits: 2 });
    // Simulate a booking that consumed one credit.
    await PassModel.updateOne({ _id: passId }, { $inc: { remaining: -1 } });
    const bookingId = await seedBooking(TENANT_A, sessionId, member.actor.userId);
    await BookingModel.updateOne(
      { _id: bookingId },
      { $set: { passId: new Types.ObjectId(passId), creditsUsed: 1 } },
    );

    const spy = vi.spyOn(PassModel, 'findOneAndUpdate').mockImplementationOnce((async () => {
      throw new Error('pass write failed');
    }) as unknown as typeof PassModel.findOneAndUpdate);

    let first = true;
    try {
      first = await refundBookingCredit({
        tenantId: tenantObjectId(),
        bookingId: new Types.ObjectId(bookingId),
        expectedPassId: new Types.ObjectId(passId),
        passService,
      });
    } finally {
      spy.mockRestore();
    }

    expect(first).toBe(false);
    const failed = await BookingModel.findById(bookingId).lean();
    expect(failed?.creditRefundedAt).toBeUndefined();
    expect(failed?.creditRefundClaimedAt).toBeUndefined();
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(1);

    const second = await refundBookingCredit({
      tenantId: tenantObjectId(),
      bookingId: new Types.ObjectId(bookingId),
      expectedPassId: new Types.ObjectId(passId),
      passService,
    });

    expect(second).toBe(true);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(2);
    expect((await BookingModel.findById(bookingId).lean())?.creditRefundedAt).toBeInstanceOf(Date);

    // A third attempt is a no-op: the credit is not returned twice.
    const third = await refundBookingCredit({
      tenantId: tenantObjectId(),
      bookingId: new Types.ObjectId(bookingId),
      expectedPassId: new Types.ObjectId(passId),
      passService,
    });
    expect(third).toBe(false);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(2);
  });

  it('does not refund a replacement activation after a cancel→rebook race', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { startAt: futureDate(7) });
    const passId = await seedPass(TENANT_A, member.actor.userId, { credits: 3 });
    await PassModel.updateOne({ _id: passId }, { $inc: { remaining: -1 } });
    const originalBookedAt = new Date(Date.now() - 60_000);
    const bookingId = await seedBooking(TENANT_A, sessionId, member.actor.userId, {
      bookedAt: originalBookedAt,
    });
    await BookingModel.updateOne(
      { _id: bookingId },
      { $set: { passId: new Types.ObjectId(passId), creditsUsed: 1 } },
    );

    const rebookedAt = new Date();
    const originalUpdate = BookingModel.findOneAndUpdate.bind(BookingModel);
    // The cancellation transitions the row, then a concurrent rebooking
    // reactivates it with a fresh activation instant before the refund runs.
    // `findOneAndUpdate` returns a query, so the wrapper preserves `.lean()`.
    const spy = vi.spyOn(BookingModel, 'findOneAndUpdate').mockImplementationOnce(((
      ...args: unknown[]
    ) => {
      const query = (
        originalUpdate as unknown as (...inner: unknown[]) => {
          lean: () => Promise<unknown>;
        }
      )(...args);
      return {
        lean: async () => {
          const cancelled = await query.lean();
          await BookingModel.updateOne(
            { _id: bookingId, tenantId: tenantObjectId() },
            {
              $set: { status: 'booked', bookedAt: rebookedAt },
              $unset: { cancelledAt: 1, cancelledBy: 1, creditRefundedAt: 1, seatReleasedAt: 1 },
            },
          );
          return cancelled;
        },
      };
    }) as unknown as typeof BookingModel.findOneAndUpdate);

    try {
      await expect(
        service.cancel(TENANT_A, member.actor.userId, ['member'], bookingId),
      ).resolves.toBeUndefined();
    } finally {
      spy.mockRestore();
    }

    // The stale cancellation must not refund the replacement activation.
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(2);
    const stored = await BookingModel.findById(bookingId).lean();
    expect(stored?.status).toBe('booked');
    expect(stored?.bookedAt?.getTime()).toBe(rebookedAt.getTime());
    expect(stored?.creditRefundedAt).toBeUndefined();
  });
});
