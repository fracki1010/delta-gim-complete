import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { ActivityModel } from '../../src/models/activity.js';
import { BookingModel } from '../../src/models/booking.js';
import { NotificationModel } from '../../src/models/notification.js';
import { PassModel } from '../../src/models/pass.js';
import { ScheduledSessionModel } from '../../src/models/scheduled-session.js';
import { SessionPoolModel } from '../../src/models/session-pool.js';
import { SessionRuleModel } from '../../src/models/session-rule.js';
import { UserModel } from '../../src/models/user.js';
import { WaitlistEntryModel } from '../../src/models/waitlist-entry.js';
import {
  addUtcDays,
  startOfUtcDay,
  utcDateToDateOnly,
} from '../../src/modules/sessions/session-rules.js';
import { createSession, writeHeaders, type TestSession } from '../helpers/session.js';
import {
  clearBookingData,
  futureDate,
  seedActivity,
  seedPass,
  TENANT_A,
} from '../helpers/booking-fixtures.js';

const app = buildApp({ apiBasePath: '/api' });

let mongo: MongoMemoryServer;
let adminA: TestSession;
let memberA: TestSession;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
  await Promise.all([
    ActivityModel.init(),
    BookingModel.init(),
    NotificationModel.init(),
    PassModel.init(),
    ScheduledSessionModel.init(),
    SessionPoolModel.init(),
    SessionRuleModel.init(),
    UserModel.init(),
    WaitlistEntryModel.init(),
  ]);

  adminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6fa11',
    email: 'admin@tenant-a.test',
    name: 'Admin A',
    tenantId: TENANT_A,
    roles: ['admin'],
  });
  memberA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6fa12',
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

/** A finite weekly grid that yields exactly one occurrence on its `from` day. */
const GRID = {
  weekdays: [1, 2, 3, 4, 5, 6, 7],
  startTime: '10:00',
  timezone: 'UTC',
} as const;

function dateOnly(date: Date): string {
  return utcDateToDateOnly(date);
}

/** A whole UTC day safely in the future, whatever the current local time is. */
function futureDay(offsetDays: number): Date {
  return startOfUtcDay(futureDate(offsetDays));
}

function generateRequest(session: TestSession, body: Record<string, unknown>) {
  return request(app).post('/api/sessions/generate').set(writeHeaders(session)).send(body);
}

function cancelRequest(session: TestSession, sessionId: string) {
  return request(app).delete(`/api/sessions/${sessionId}`).set(writeHeaders(session));
}

function bookRequest(session: TestSession, sessionId: string) {
  return request(app).post(`/api/sessions/${sessionId}/bookings`).set(writeHeaders(session));
}

describe('regeneration restores cancelled occurrences', () => {
  it('reactivates a cancelled occurrence, clears the cancel metadata, and keeps the pool consistent', async () => {
    const activityId = await seedActivity(TENANT_A);
    const day = dateOnly(futureDay(10));
    const tenant = new Types.ObjectId(TENANT_A);

    const first = await generateRequest(adminA, { ...GRID, activityId, from: day, to: day });
    expect(first.status).toBe(200);
    expect(first.body.created).toBe(1);

    const sessionId = first.body.sessions[0].id as string;
    const original = await ScheduledSessionModel.findById(sessionId).lean();
    expect(original?.status).toBe('scheduled');
    expect(original?.bookedCount).toBe(0);

    const cancelled = await cancelRequest(adminA, sessionId);
    expect(cancelled.status).toBe(204);

    const afterCancel = await ScheduledSessionModel.findById(sessionId).lean();
    expect(afterCancel?.status).toBe('cancelled');
    expect(afterCancel?.cancelledAt).toBeTruthy();
    expect(afterCancel?.bookedCount).toBe(0);
    expect(
      await SessionPoolModel.findOne({ tenantId: tenant, startsAt: original!.startAt }).lean(),
    ).toMatchObject({ capacity: 0, bookedCount: 0 });

    const second = await generateRequest(adminA, { ...GRID, activityId, from: day, to: day });
    expect(second.status).toBe(200);
    // The occurrence already existed, so nothing was inserted again.
    expect(second.body.created).toBe(0);

    const restored = await ScheduledSessionModel.findById(sessionId).lean();
    expect(restored?.status).toBe('scheduled');
    expect(restored?.cancelledAt).toBeUndefined();
    expect(restored?.cancellationReason).toBeUndefined();
    expect(restored?.bookedCount).toBe(0);
    expect(
      await ScheduledSessionModel.countDocuments({
        tenantId: tenant,
        activityId: new Types.ObjectId(activityId),
      }),
    ).toBe(1);

    // The restored occurrence counts toward the window again; the claim
    // counter is untouched because the cascade already released the seats.
    expect(
      await SessionPoolModel.findOne({ tenantId: tenant, startsAt: original!.startAt }).lean(),
    ).toMatchObject({ capacity: original!.capacity, bookedCount: 0 });
  });

  it('notifies refunded members and never re-charges their credits', async () => {
    const activityId = await seedActivity(TENANT_A);
    const passId = await seedPass(TENANT_A, memberA.actor.userId, { credits: 2 });
    const day = dateOnly(futureDay(12));
    const tenant = new Types.ObjectId(TENANT_A);
    const user = new Types.ObjectId(memberA.actor.userId);

    const first = await generateRequest(adminA, { ...GRID, activityId, from: day, to: day });
    const sessionId = first.body.sessions[0].id as string;

    const booked = await bookRequest(memberA, sessionId);
    expect(booked.status).toBe(201);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(1);

    expect((await cancelRequest(adminA, sessionId)).status).toBe(204);
    // The cancellation cascade refunds the consumed credit.
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(2);

    const second = await generateRequest(adminA, { ...GRID, activityId, from: day, to: day });
    expect(second.status).toBe(200);

    const notification = await NotificationModel.findOne({
      tenantId: tenant,
      userId: user,
      type: 'session_available',
    }).lean();

    expect(notification).not.toBeNull();
    expect(notification?.body).toContain('CrossFit');
    expect(notification?.body).toContain('volvió a estar disponible');
    expect(notification?.body).toContain('reservá de nuevo');
    expect(notification?.data).toMatchObject({ sessionId, activityName: 'CrossFit' });

    // The booking stays cancelled and the refunded credit is not spent again.
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(2);
    expect((await BookingModel.findOne({ sessionId }).lean())?.status).toBe('cancelled');
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(0);
  });

  it('leaves a scheduled match untouched and is idempotent on re-runs', async () => {
    const activityId = await seedActivity(TENANT_A);
    const day = dateOnly(futureDay(14));
    const tenant = new Types.ObjectId(TENANT_A);

    const first = await generateRequest(adminA, { ...GRID, activityId, from: day, to: day });
    const sessionId = first.body.sessions[0].id as string;
    const original = await ScheduledSessionModel.findById(sessionId).lean();

    const again = await generateRequest(adminA, { ...GRID, activityId, from: day, to: day });
    const twice = await generateRequest(adminA, { ...GRID, activityId, from: day, to: day });

    expect(again.body.created).toBe(0);
    expect(twice.body.created).toBe(0);

    const stored = await ScheduledSessionModel.findById(sessionId).lean();
    expect(stored?._id.toString()).toBe(sessionId);
    expect(stored?.status).toBe('scheduled');
    expect(stored?.cancelledAt).toBeUndefined();
    expect(stored?.bookedCount).toBe(original!.bookedCount);
    expect(await ScheduledSessionModel.countDocuments({ tenantId: tenant })).toBe(1);
  });

  it('reactivates cancelled occurrences from the infinite materializer path and notifies members', async () => {
    const activityId = await seedActivity(TENANT_A);
    const tenant = new Types.ObjectId(TENANT_A);
    const target = futureDay(16);
    const startAt = new Date(target.getTime() + 10 * 3_600_000);

    await SessionRuleModel.create({
      tenantId: tenant,
      activityId: new Types.ObjectId(activityId),
      coachId: null,
      weekdays: [...GRID.weekdays],
      startTime: GRID.startTime,
      durationMinutes: 60,
      capacity: 10,
      timezone: GRID.timezone,
      startsOn: addUtcDays(target, -1),
      endsOn: null,
      exceptions: [],
      // Behind the target day, so the agenda read resumes exactly there.
      materializedThrough: addUtcDays(target, -1),
      isActive: true,
      ruleKey: 'reactivation-infinite',
    });

    const session = await ScheduledSessionModel.create({
      tenantId: tenant,
      activityId: new Types.ObjectId(activityId),
      coachId: null,
      startAt,
      endAt: new Date(startAt.getTime() + 3_600_000),
      timezone: GRID.timezone,
      capacity: 10,
      bookedCount: 0,
      status: 'cancelled',
      cancelledAt: new Date(),
      cancellationReason: 'Mantenimiento',
      source: 'manual',
    });

    await BookingModel.create({
      tenantId: tenant,
      sessionId: session._id,
      userId: new Types.ObjectId(memberA.actor.userId),
      status: 'cancelled',
      cancelledAt: new Date(),
      cancelledBy: 'session_cancelled',
    });

    const response = await request(app)
      .get(`/api/sessions?from=${dateOnly(target)}&to=${dateOnly(target)}&timezone=UTC`)
      .set(writeHeaders(memberA));

    expect(response.status).toBe(200);

    const restored = await ScheduledSessionModel.findById(session._id).lean();
    expect(restored?.status).toBe('scheduled');
    expect(restored?.cancelledAt).toBeUndefined();
    expect(restored?.cancellationReason).toBeUndefined();
    expect(restored?.bookedCount).toBe(0);

    const notification = await NotificationModel.findOne({
      tenantId: tenant,
      userId: new Types.ObjectId(memberA.actor.userId),
      type: 'session_available',
    }).lean();
    expect(notification).not.toBeNull();
    expect(notification?.data).toMatchObject({ sessionId: String(session._id) });
  });

  it('keeps generation successful when the reactivation notification fails', async () => {
    const activityId = await seedActivity(TENANT_A);
    const day = dateOnly(futureDay(18));
    const tenant = new Types.ObjectId(TENANT_A);

    const first = await generateRequest(adminA, { ...GRID, activityId, from: day, to: day });
    const sessionId = first.body.sessions[0].id as string;
    await cancelRequest(adminA, sessionId);

    // A refunded row makes the reactivation actually attempt a notification.
    await BookingModel.create({
      tenantId: tenant,
      sessionId: new Types.ObjectId(sessionId),
      userId: new Types.ObjectId(memberA.actor.userId),
      status: 'cancelled',
      cancelledAt: new Date(),
      cancelledBy: 'session_cancelled',
    });

    const createSpy = vi
      .spyOn(NotificationModel, 'create')
      .mockRejectedValueOnce(new Error('notification transport down'));

    try {
      const second = await generateRequest(adminA, { ...GRID, activityId, from: day, to: day });
      expect(second.status).toBe(200);
      expect((await ScheduledSessionModel.findById(sessionId).lean())?.status).toBe('scheduled');
    } finally {
      createSpy.mockRestore();
    }

    // No phantom notification and a single restored occurrence.
    expect(
      await NotificationModel.countDocuments({ tenantId: tenant, type: 'session_available' }),
    ).toBe(0);
    expect(await ScheduledSessionModel.countDocuments({ tenantId: tenant })).toBe(1);
  });
});
