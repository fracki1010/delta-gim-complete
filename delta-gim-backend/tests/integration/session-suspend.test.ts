import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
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
import { WaitlistEntryModel } from '../../src/models/waitlist-entry.js';
import { createSession, writeHeaders, type TestSession } from '../helpers/session.js';
import {
  clearBookingData,
  futureDate,
  seedActivity,
  seedPass,
  TENANT_A,
  TENANT_B,
} from '../helpers/booking-fixtures.js';

const app = buildApp({ apiBasePath: '/api' });

let mongo: MongoMemoryServer;
let adminA: TestSession;
let memberA: TestSession;
let receptionA: TestSession;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
  await Promise.all([
    ActivityModel.init(),
    BookingModel.init(),
    PassModel.init(),
    ScheduledSessionModel.init(),
    SessionPoolModel.init(),
    UserModel.init(),
    WaitlistEntryModel.init(),
  ]);

  adminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f811',
    email: 'admin@tenant-a.test',
    name: 'Admin A',
    tenantId: TENANT_A,
    roles: ['admin'],
  });
  memberA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f812',
    email: 'member@tenant-a.test',
    name: 'Member A',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  receptionA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f813',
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

interface SeedSessionOptions {
  startAt: Date;
  capacity?: number;
  bookedCount?: number;
  status?: 'scheduled' | 'cancelled';
  coachId?: string | null;
}

async function seedSessionAt(
  tenantId: string,
  activityId: string,
  options: SeedSessionOptions,
): Promise<string> {
  const session = await ScheduledSessionModel.create({
    tenantId: new Types.ObjectId(tenantId),
    activityId: new Types.ObjectId(activityId),
    coachId: options.coachId ? new Types.ObjectId(options.coachId) : null,
    startAt: options.startAt,
    endAt: new Date(options.startAt.getTime() + 60 * 60_000),
    timezone: 'America/New_York',
    capacity: options.capacity ?? 10,
    bookedCount: options.bookedCount ?? 0,
    status: options.status ?? 'scheduled',
    ...(options.status === 'cancelled' ? { cancelledAt: new Date() } : {}),
    source: 'manual',
  });
  return String(session._id);
}

async function seedCoach(tenantId: string, email: string): Promise<string> {
  const coach = await UserModel.create({
    googleId: `g-${email}`,
    email,
    name: 'Coach',
    tenantId: new Types.ObjectId(tenantId),
    roles: ['coach'],
    status: 'active',
  });
  return String(coach._id);
}

/** The UTC calendar day of an instant, the date-only value the endpoint expects. */
function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function suspendRequest(session: TestSession, body: Record<string, unknown>) {
  return request(app).post('/api/sessions/suspend').set(writeHeaders(session)).send(body);
}

async function statusOf(id: string): Promise<string | undefined> {
  return (await ScheduledSessionModel.findById(id).lean())?.status;
}

describe('POST /api/sessions/suspend', () => {
  it('suspends every scheduled session of one activity in a single-day range', async () => {
    const activityA = await seedActivity(TENANT_A);
    const activityB = await seedActivity(TENANT_A);
    const morning = await seedSessionAt(TENANT_A, activityA, {
      startAt: new Date('2026-04-10T09:00:00.000Z'),
    });
    const evening = await seedSessionAt(TENANT_A, activityA, {
      startAt: new Date('2026-04-10T18:00:00.000Z'),
    });
    const otherActivity = await seedSessionAt(TENANT_A, activityB, {
      startAt: new Date('2026-04-10T12:00:00.000Z'),
    });
    const nextDay = await seedSessionAt(TENANT_A, activityA, {
      startAt: new Date('2026-04-11T12:00:00.000Z'),
    });

    const response = await suspendRequest(adminA, {
      activityId: activityA,
      from: '2026-04-10',
      to: '2026-04-10',
      reason: 'Mantenimiento del salón',
    });

    expect(response.status).toBe(200);
    expect(response.body.suspended).toBe(2);
    expect(new Set(response.body.sessionIds)).toEqual(new Set([morning, evening]));
    expect(await statusOf(morning)).toBe('cancelled');
    expect(await statusOf(evening)).toBe('cancelled');
    expect(await statusOf(otherActivity)).toBe('scheduled');
    expect(await statusOf(nextDay)).toBe('scheduled');

    const stored = await ScheduledSessionModel.findById(morning).lean();
    expect(stored?.cancellationReason).toBe('Mantenimiento del salón');
  });

  it('covers every day of a multi-day range, including the whole last day', async () => {
    const activityId = await seedActivity(TENANT_A);
    const first = await seedSessionAt(TENANT_A, activityId, {
      startAt: new Date('2026-04-10T09:00:00.000Z'),
    });
    const middle = await seedSessionAt(TENANT_A, activityId, {
      startAt: new Date('2026-04-12T15:00:00.000Z'),
    });
    const lastLate = await seedSessionAt(TENANT_A, activityId, {
      startAt: new Date('2026-04-13T23:30:00.000Z'),
    });
    // 03:00Z is midnight of April 14 in the gym zone (UTC-3), so it stays
    // outside the inclusive local window.
    const outside = await seedSessionAt(TENANT_A, activityId, {
      startAt: new Date('2026-04-14T03:00:00.000Z'),
    });

    const response = await suspendRequest(adminA, {
      activityId,
      from: '2026-04-10',
      to: '2026-04-13',
    });

    expect(response.status).toBe(200);
    expect(response.body.suspended).toBe(3);
    expect(new Set(response.body.sessionIds)).toEqual(new Set([first, middle, lastLate]));
    expect(await statusOf(outside)).toBe('scheduled');
  });

  it('suspends every activity in the range when activityId is omitted', async () => {
    const activityA = await seedActivity(TENANT_A);
    const activityB = await seedActivity(TENANT_A);
    const sessionA = await seedSessionAt(TENANT_A, activityA, {
      startAt: new Date('2026-05-04T10:00:00.000Z'),
    });
    const sessionB = await seedSessionAt(TENANT_A, activityB, {
      startAt: new Date('2026-05-04T16:00:00.000Z'),
    });

    const response = await suspendRequest(adminA, {
      from: '2026-05-04',
      to: '2026-05-04',
    });

    expect(response.status).toBe(200);
    expect(response.body.suspended).toBe(2);
    expect(await statusOf(sessionA)).toBe('cancelled');
    expect(await statusOf(sessionB)).toBe('cancelled');
  });

  it('restricts the suspension to a coach when coachId is provided', async () => {
    const activityId = await seedActivity(TENANT_A);
    const coachOne = await seedCoach(TENANT_A, 'coach-one@tenant-a.test');
    const coachTwo = await seedCoach(TENANT_A, 'coach-two@tenant-a.test');
    const byCoachOne = await seedSessionAt(TENANT_A, activityId, {
      startAt: new Date('2026-05-05T10:00:00.000Z'),
      coachId: coachOne,
    });
    const byCoachTwo = await seedSessionAt(TENANT_A, activityId, {
      startAt: new Date('2026-05-05T12:00:00.000Z'),
      coachId: coachTwo,
    });

    const response = await suspendRequest(adminA, {
      coachId: coachOne,
      from: '2026-05-05',
      to: '2026-05-05',
    });

    expect(response.status).toBe(200);
    expect(response.body.sessionIds).toEqual([byCoachOne]);
    expect(await statusOf(byCoachOne)).toBe('cancelled');
    expect(await statusOf(byCoachTwo)).toBe('scheduled');
  });

  it('cancels bookings, refunds the credit, and releases the pool seat', async () => {
    const activityId = await seedActivity(TENANT_A);
    const passId = await seedPass(TENANT_A, memberA.actor.userId, { credits: 3 });
    const startAt = futureDate(7);
    const sessionId = await seedSessionAt(TENANT_A, activityId, { startAt, capacity: 3 });

    const booked = await request(app)
      .post(`/api/sessions/${sessionId}/bookings`)
      .set(writeHeaders(memberA));
    expect(booked.status).toBe(201);

    const tenant = new Types.ObjectId(TENANT_A);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(2);
    expect(
      await SessionPoolModel.findOne({ tenantId: tenant, startsAt: startAt }).lean(),
    ).toMatchObject({ capacity: 3, bookedCount: 1 });

    // The UTC override keeps the fixture independent of the gym zone.
    const response = await suspendRequest(adminA, {
      activityId,
      from: utcDay(startAt),
      to: utcDay(startAt),
      timezone: 'UTC',
    });

    expect(response.status).toBe(200);
    expect(response.body.suspended).toBe(1);

    const booking = await BookingModel.findOne({ sessionId }).lean();
    expect(booking?.status).toBe('cancelled');
    expect(booking?.cancelledBy).toBe('session_cancelled');

    // No penalty for a cancelled session: the consumed credit goes back.
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(3);
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(0);
    expect(
      await SessionPoolModel.findOne({ tenantId: tenant, startsAt: startAt }).lean(),
    ).toMatchObject({ bookedCount: 0 });
  });

  it('skips already-cancelled sessions and is idempotent', async () => {
    const activityId = await seedActivity(TENANT_A);
    const scheduled = await seedSessionAt(TENANT_A, activityId, {
      startAt: new Date('2026-06-01T10:00:00.000Z'),
    });
    const alreadyCancelled = await seedSessionAt(TENANT_A, activityId, {
      startAt: new Date('2026-06-01T12:00:00.000Z'),
      status: 'cancelled',
    });

    const first = await suspendRequest(adminA, {
      activityId,
      from: '2026-06-01',
      to: '2026-06-01',
    });
    const second = await suspendRequest(adminA, {
      activityId,
      from: '2026-06-01',
      to: '2026-06-01',
    });

    expect(first.status).toBe(200);
    expect(first.body).toEqual({ suspended: 1, sessionIds: [scheduled] });
    expect(second.status).toBe(200);
    expect(second.body).toEqual({ suspended: 0, sessionIds: [] });
    expect(await statusOf(scheduled)).toBe('cancelled');
    expect(await statusOf(alreadyCancelled)).toBe('cancelled');
  });

  it('rejects an inverted range', async () => {
    const response = await suspendRequest(adminA, {
      from: '2026-07-10',
      to: '2026-07-01',
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects a range wider than the agenda window', async () => {
    const response = await suspendRequest(adminA, {
      from: '2026-01-01',
      to: '2026-04-10',
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('RANGE_TOO_LARGE');
  });

  it('forbids any role other than admin', async () => {
    const asMember = await suspendRequest(memberA, { from: '2026-08-01', to: '2026-08-01' });
    const asReception = await suspendRequest(receptionA, { from: '2026-08-01', to: '2026-08-01' });

    expect(asMember.status).toBe(403);
    expect(asMember.body.error.code).toBe('FORBIDDEN');
    expect(asReception.status).toBe(403);
  });

  it('suspends only the caller tenant sessions', async () => {
    const activityA = await seedActivity(TENANT_A);
    const activityB = await seedActivity(TENANT_B);
    const mine = await seedSessionAt(TENANT_A, activityA, {
      startAt: new Date('2026-09-09T10:00:00.000Z'),
    });
    const foreign = await seedSessionAt(TENANT_B, activityB, {
      startAt: new Date('2026-09-09T10:00:00.000Z'),
    });

    const response = await suspendRequest(adminA, {
      from: '2026-09-09',
      to: '2026-09-09',
    });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ suspended: 1, sessionIds: [mine] });
    expect(await statusOf(mine)).toBe('cancelled');
    expect(await statusOf(foreign)).toBe('scheduled');
  });
});
