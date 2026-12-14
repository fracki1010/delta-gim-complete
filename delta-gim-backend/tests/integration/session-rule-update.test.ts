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
import { SessionRuleModel } from '../../src/models/session-rule.js';
import { UserModel } from '../../src/models/user.js';
import { WaitlistEntryModel } from '../../src/models/waitlist-entry.js';
import {
  addUtcDays,
  ensureInfiniteRules,
  startOfUtcDay,
} from '../../src/modules/sessions/session-rules.js';
import { createSession, writeHeaders, type TestSession } from '../helpers/session.js';
import {
  clearBookingData,
  futureDate,
  pastDate,
  seedActivity,
  seedPass,
  TENANT_A,
  TENANT_B,
} from '../helpers/booking-fixtures.js';

const app = buildApp({ apiBasePath: '/api' });

let mongo: MongoMemoryServer;
let adminA: TestSession;
let adminB: TestSession;
let memberA: TestSession;
let coachA: TestSession;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
  await Promise.all([
    ActivityModel.init(),
    BookingModel.init(),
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
  adminB = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6fa21',
    email: 'admin@tenant-b.test',
    name: 'Admin B',
    tenantId: TENANT_B,
    roles: ['admin'],
  });
  memberA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6fa12',
    email: 'member@tenant-a.test',
    name: 'Member A',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  coachA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6fa13',
    email: 'coach@tenant-a.test',
    name: 'Coach A',
    tenantId: TENANT_A,
    roles: ['coach'],
  });
});

afterAll(async () => {
  await disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await clearBookingData();
  await SessionRuleModel.deleteMany({});
  // assertCoach reads the user document, and clearBookingData removes users,
  // so the coach is seeded here, after the clear.
  await UserModel.create({
    _id: new Types.ObjectId(coachA.actor.userId),
    googleId: 'google-coach-a',
    email: 'coach@tenant-a.test',
    emailVerified: true,
    name: 'Coach A',
    tenantId: new Types.ObjectId(TENANT_A),
    roles: ['coach'],
    status: 'active',
  });
});

/** A future, infinite rule at 10:00 UTC with capacity 10. */
async function seedRule(tenantId: string, activityId: string): Promise<string> {
  const rule = await SessionRuleModel.create({
    tenantId: new Types.ObjectId(tenantId),
    activityId: new Types.ObjectId(activityId),
    coachId: null,
    weekdays: [1, 2, 3, 4, 5, 6, 7],
    startTime: '10:00',
    durationMinutes: 60,
    capacity: 10,
    timezone: 'UTC',
    startsOn: addUtcDays(startOfUtcDay(new Date()), 5),
    endsOn: null,
    exceptions: [],
    materializedThrough: null,
    isActive: true,
    ruleKey: `rule-${new Types.ObjectId().toString()}`,
  });
  return String(rule._id);
}

async function seedSessionAt(
  tenantId: string,
  activityId: string,
  startAt: Date,
  ruleId: string,
  capacity = 10,
): Promise<string> {
  const session = await ScheduledSessionModel.create({
    tenantId: new Types.ObjectId(tenantId),
    activityId: new Types.ObjectId(activityId),
    coachId: null,
    startAt,
    endAt: new Date(startAt.getTime() + 60 * 60_000),
    timezone: 'UTC',
    capacity,
    bookedCount: 0,
    status: 'scheduled',
    source: 'generated',
    ruleId: new Types.ObjectId(ruleId),
  });
  return String(session._id);
}

function patchRule(session: TestSession, ruleId: string, body: Record<string, unknown>) {
  return request(app)
    .patch(`/api/sessions/rules/${ruleId}`)
    .set(writeHeaders(session))
    .send(body);
}

async function bookSession(member: TestSession, sessionId: string) {
  return request(app).post(`/api/sessions/${sessionId}/bookings`).set(writeHeaders(member));
}

describe('PATCH /api/sessions/rules/:id', () => {
  it('applies a coach change to future occurrences only', async () => {
    const activityId = await seedActivity(TENANT_A);
    const ruleId = await seedRule(TENANT_A, activityId);
    const future = await seedSessionAt(TENANT_A, activityId, futureDate(7), ruleId);
    const past = await seedSessionAt(TENANT_A, activityId, pastDate(2), ruleId);

    const response = await patchRule(adminA, ruleId, { coachId: coachA.actor.userId });

    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect(response.body.coachId).toBe(coachA.actor.userId);
    expect(String((await ScheduledSessionModel.findById(future).lean())?.coachId)).toBe(
      coachA.actor.userId,
    );
    expect((await ScheduledSessionModel.findById(past).lean())?.coachId).toBeNull();
  });

  it('blocks the whole edit when capacity would drop below booked', async () => {
    const activityId = await seedActivity(TENANT_A);
    const ruleId = await seedRule(TENANT_A, activityId);
    const crowded = await seedSessionAt(TENANT_A, activityId, futureDate(7), ruleId, 5);
    const quiet = await seedSessionAt(TENANT_A, activityId, futureDate(8), ruleId, 5);
    // Two booked seats on one occurrence: lowering capacity to 1 must be rejected.
    await ScheduledSessionModel.updateOne({ _id: crowded }, { $set: { bookedCount: 2 } });

    const response = await patchRule(adminA, ruleId, { capacity: 1 });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('CAPACITY_BELOW_BOOKED');
    // Neither occurrence changed, including the one with room to spare.
    expect((await ScheduledSessionModel.findById(crowded).lean())?.capacity).toBe(5);
    expect((await ScheduledSessionModel.findById(quiet).lean())?.capacity).toBe(5);
    expect((await SessionRuleModel.findById(ruleId).lean())?.capacity).toBe(10);
  });

  it('applies a capacity increase silently to future occurrences', async () => {
    const activityId = await seedActivity(TENANT_A);
    const ruleId = await seedRule(TENANT_A, activityId);
    const future = await seedSessionAt(TENANT_A, activityId, futureDate(7), ruleId, 5);

    const response = await patchRule(adminA, ruleId, { capacity: 12 });

    expect(response.status).toBe(200);
    expect((await ScheduledSessionModel.findById(future).lean())?.capacity).toBe(12);
    expect((await SessionRuleModel.findById(ruleId).lean())?.capacity).toBe(12);
  });

  it('refunds and notifies booked members when the time changes', async () => {
    const activityId = await seedActivity(TENANT_A);
    const passId = await seedPass(TENANT_A, memberA.actor.userId, { credits: 3 });
    const ruleId = await seedRule(TENANT_A, activityId);
    const startAt = futureDate(7);
    const sessionId = await seedSessionAt(TENANT_A, activityId, startAt, ruleId, 3);
    expect((await bookSession(memberA, sessionId)).status).toBe(201);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(2);

    const response = await patchRule(adminA, ruleId, { startTime: '11:00' });

    expect(response.status).toBe(200);
    expect(response.body.startTime).toBe('11:00');
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.status).toBe('cancelled');
    expect((await BookingModel.findOne({ sessionId }).lean())?.status).toBe('cancelled');
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(3);

    // New occurrences are generated at the new time from the edit date onward.
    await ensureInfiniteRules(TENANT_A, addUtcDays(startOfUtcDay(new Date()), 20));
    const regenerated = await ScheduledSessionModel.find({
      tenantId: new Types.ObjectId(TENANT_A),
      ruleId: new Types.ObjectId(ruleId),
      status: 'scheduled',
    }).lean();
    expect(regenerated.length).toBeGreaterThan(0);
    for (const session of regenerated) {
      expect(session.startAt.getUTCHours()).toBe(11);
    }
  });

  it('enforces admin RBAC and tenancy', async () => {
    const activityB = await seedActivity(TENANT_B);
    const foreignRule = await seedRule(TENANT_B, activityB);

    const member = await patchRule(memberA, foreignRule, { capacity: 5 });
    expect(member.status).toBe(403);

    const foreign = await patchRule(adminA, foreignRule, { capacity: 5 });
    expect(foreign.status).toBe(404);
    expect(foreign.body.error.code).toBe('RULE_NOT_FOUND');

    const owner = await patchRule(adminB, foreignRule, { capacity: 5 });
    expect(owner.status).toBe(200);
  });

  it('rejects an empty body', async () => {
    const activityId = await seedActivity(TENANT_A);
    const ruleId = await seedRule(TENANT_A, activityId);

    const response = await patchRule(adminA, ruleId, {});
    expect(response.status).toBe(400);
  });
});
