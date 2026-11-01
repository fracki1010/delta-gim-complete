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
  seedPass,
  seedSession,
  TENANT_A,
} from '../helpers/booking-fixtures.js';

const app = buildApp({ apiBasePath: '/api' });

let mongo: MongoMemoryServer;
let adminA: TestSession;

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
    userId: '64b7f0c2f1a2b3c4d5e6f761',
    email: 'admin@tenant-a.test',
    name: 'Admin A',
    tenantId: TENANT_A,
    roles: ['admin'],
  });
});

afterAll(async () => {
  await disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await clearBookingData();
});

let memberSequence = 0;

async function makeMember(): Promise<TestSession> {
  memberSequence += 1;
  const userId = new Types.ObjectId().toString();
  const session = await createSession({
    userId,
    email: `member-${memberSequence}@tenant-a.test`,
    name: `Member ${memberSequence}`,
    tenantId: TENANT_A,
    roles: ['member'],
  });
  await seedPass(TENANT_A, userId, { credits: 100 });
  return session;
}

function book(member: TestSession, sessionId: string) {
  return request(app).post(`/api/sessions/${sessionId}/bookings`).set(writeHeaders(member));
}

function patchSession(sessionId: string, body: Record<string, unknown>) {
  return request(app).patch(`/api/sessions/${sessionId}`).set(writeHeaders(adminA)).send(body);
}

describe('moving a booked session', () => {
  it('rejects a time change when the session already holds seats', async () => {
    const activityId = await seedActivity(TENANT_A);
    const startAt = futureDate(7);
    const sessionId = await seedSession(TENANT_A, activityId, { startAt, capacity: 3 });
    const member = await makeMember();
    expect((await book(member, sessionId)).status).toBe(201);

    const moved = await patchSession(sessionId, {
      startAt: new Date(startAt.getTime() + 3_600_000).toISOString(),
    });

    expect(moved.status).toBe(409);
    expect(moved.body.error.code).toBe('SESSION_HAS_BOOKINGS');
    expect(moved.body.error.message).toContain('reservas activas');

    const stored = await ScheduledSessionModel.findById(sessionId).lean();
    expect(stored?.startAt.getTime()).toBe(startAt.getTime());
    expect(stored?.endAt.getTime()).toBe(startAt.getTime() + 3_600_000);
  });

  it('still allows capacity and coach edits without a time change', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: futureDate(7),
      capacity: 3,
    });
    const member = await makeMember();
    expect((await book(member, sessionId)).status).toBe(201);

    const raised = await patchSession(sessionId, { capacity: 5 });
    const coachCleared = await patchSession(sessionId, { coachId: null });

    expect(raised.status).toBe(200);
    expect(raised.body.session.capacity).toBe(5);
    expect(coachCleared.status).toBe(200);
    expect(coachCleared.body.session.coachId).toBeNull();
  });
});

describe('shared pool capacity floor', () => {
  it('rejects a capacity edit that pushes the pool below its claimed seats', async () => {
    const largeActivity = await seedActivity(TENANT_A);
    const smallActivity = await seedActivity(TENANT_A);
    const startAt = futureDate(7);
    const largeId = await seedSession(TENANT_A, largeActivity, { startAt, capacity: 4 });
    const smallId = await seedSession(TENANT_A, smallActivity, { startAt, capacity: 4 });

    const members = await Promise.all(Array.from({ length: 6 }, () => makeMember()));
    for (const member of members) {
      expect((await book(member, smallId)).status).toBe(201);
    }

    const tenant = new Types.ObjectId(TENANT_A);
    expect(
      await SessionPoolModel.findOne({ tenantId: tenant, startsAt: startAt }).lean(),
    ).toMatchObject({ capacity: 8, bookedCount: 6 });
    expect((await ScheduledSessionModel.findById(smallId).lean())?.bookedCount).toBe(6);

    // The large class lends four seats it never uses. Shrinking it to one would
    // leave only five planned seats for six claimed ones.
    const rejected = await patchSession(largeId, { capacity: 1 });
    expect(rejected.status).toBe(409);
    expect(rejected.body.error.code).toBe('CAPACITY_BELOW_POOL_BOOKED');
    expect((await ScheduledSessionModel.findById(largeId).lean())?.capacity).toBe(4);
    expect(
      await SessionPoolModel.findOne({ tenantId: tenant, startsAt: startAt }).lean(),
    ).toMatchObject({ capacity: 8, bookedCount: 6 });

    // Two seats keep the pool exactly at its claim count, so the edit lands.
    const accepted = await patchSession(largeId, { capacity: 2 });
    expect(accepted.status).toBe(200);
    expect(
      await SessionPoolModel.findOne({ tenantId: tenant, startsAt: startAt }).lean(),
    ).toMatchObject({ capacity: 6, bookedCount: 6 });
  });

  it('still reports the session-level capacity error first', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: futureDate(7),
      capacity: 4,
    });
    const members = await Promise.all(Array.from({ length: 4 }, () => makeMember()));
    for (const member of members) {
      expect((await book(member, sessionId)).status).toBe(201);
    }

    const rejected = await patchSession(sessionId, { capacity: 2 });

    expect(rejected.status).toBe(409);
    expect(rejected.body.error.code).toBe('CAPACITY_BELOW_BOOKED');
  });
});
