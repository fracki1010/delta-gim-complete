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
    userId: '64b7f0c2f1a2b3c4d5e6f911',
    email: 'admin@tenant-a.test',
    name: 'Admin A',
    tenantId: TENANT_A,
    roles: ['admin'],
  });
  adminB = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f921',
    email: 'admin@tenant-b.test',
    name: 'Admin B',
    tenantId: TENANT_B,
    roles: ['admin'],
  });
  memberA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f912',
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
  await SessionRuleModel.deleteMany({});
});

/** A future, infinite rule with a unique grid identity. */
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

interface SeedSessionOptions {
  startAt: Date;
  capacity?: number;
  status?: 'scheduled' | 'cancelled';
  ruleId?: string | null;
  generationKey?: string;
}

async function seedSessionAt(
  tenantId: string,
  activityId: string,
  options: SeedSessionOptions,
): Promise<string> {
  const session = await ScheduledSessionModel.create({
    tenantId: new Types.ObjectId(tenantId),
    activityId: new Types.ObjectId(activityId),
    coachId: null,
    startAt: options.startAt,
    endAt: new Date(options.startAt.getTime() + 60 * 60_000),
    timezone: 'UTC',
    capacity: options.capacity ?? 10,
    bookedCount: 0,
    status: options.status ?? 'scheduled',
    ...(options.status === 'cancelled' ? { cancelledAt: new Date() } : {}),
    source: options.ruleId ? 'generated' : 'manual',
    ...(options.ruleId ? { ruleId: new Types.ObjectId(options.ruleId) } : {}),
    ...(options.generationKey ? { generationKey: options.generationKey } : {}),
  });
  return String(session._id);
}

function deleteRuleRequest(session: TestSession, ruleId: string) {
  return request(app).post(`/api/sessions/rules/${ruleId}/delete`).set(writeHeaders(session));
}

async function statusOf(id: string): Promise<string | undefined> {
  return (await ScheduledSessionModel.findById(id).lean())?.status;
}

describe('POST /api/sessions/rules/:id/delete', () => {
  it('cancels only the rule future sessions and is idempotent', async () => {
    const activityA = await seedActivity(TENANT_A);
    const activityB = await seedActivity(TENANT_A);
    const ruleId = await seedRule(TENANT_A, activityA);

    const nextWeek = await seedSessionAt(TENANT_A, activityA, {
      startAt: futureDate(7),
      ruleId,
    });
    const weekAfter = await seedSessionAt(TENANT_A, activityA, {
      startAt: futureDate(10),
      ruleId,
    });
    // Same activity but a manual occurrence: not owned by the rule.
    const manual = await seedSessionAt(TENANT_A, activityA, { startAt: futureDate(8) });
    // Another activity in the same window must stay scheduled.
    const otherActivity = await seedSessionAt(TENANT_A, activityB, { startAt: futureDate(7) });
    // The delete only touches future occurrences.
    const past = await seedSessionAt(TENANT_A, activityA, {
      startAt: pastDate(2),
      ruleId,
    });

    const response = await deleteRuleRequest(adminA, ruleId);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ deleted: 2 });
    expect(await statusOf(nextWeek)).toBe('cancelled');
    expect(await statusOf(weekAfter)).toBe('cancelled');
    expect(await statusOf(manual)).toBe('scheduled');
    expect(await statusOf(otherActivity)).toBe('scheduled');
    expect(await statusOf(past)).toBe('scheduled');

    const rule = await SessionRuleModel.findById(ruleId).lean();
    expect(rule!.isActive).toBe(false);

    // Re-running is an idempotent no-op.
    const again = await deleteRuleRequest(adminA, ruleId);
    expect(again.status).toBe(200);
    expect(again.body).toEqual({ deleted: 0 });
  });

  it('matches legacy occurrences through the generationKey fallback', async () => {
    const activityId = await seedActivity(TENANT_A);
    const ruleId = await seedRule(TENANT_A, activityId);
    const startAt = futureDate(7);
    const generationKey = `${activityId}:10:00:UTC:${startAt.toISOString().slice(0, 10)}`;

    // No ruleId, exactly like sessions materialized before the backfill.
    const legacy = await seedSessionAt(TENANT_A, activityId, { startAt, generationKey });

    const response = await deleteRuleRequest(adminA, ruleId);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ deleted: 1 });
    expect(await statusOf(legacy)).toBe('cancelled');
  });

  it('refunds a booked member and releases the seat', async () => {
    const activityId = await seedActivity(TENANT_A);
    const passId = await seedPass(TENANT_A, memberA.actor.userId, { credits: 3 });
    const ruleId = await seedRule(TENANT_A, activityId);
    const startAt = futureDate(7);
    const sessionId = await seedSessionAt(TENANT_A, activityId, {
      startAt,
      ruleId,
      capacity: 3,
    });

    const booked = await request(app)
      .post(`/api/sessions/${sessionId}/bookings`)
      .set(writeHeaders(memberA));
    expect(booked.status).toBe(201);

    const tenant = new Types.ObjectId(TENANT_A);
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(2);

    const response = await deleteRuleRequest(adminA, ruleId);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ deleted: 1 });

    const booking = await BookingModel.findOne({ sessionId }).lean();
    expect(booking?.status).toBe('cancelled');
    expect(booking?.cancelledBy).toBe('session_cancelled');
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(3);
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.bookedCount).toBe(0);
    expect(
      await SessionPoolModel.findOne({ tenantId: tenant, startsAt: startAt }).lean(),
    ).toMatchObject({ bookedCount: 0 });
  });

  it('stops materializing new occurrences', async () => {
    const activityId = await seedActivity(TENANT_A);
    const ruleId = await seedRule(TENANT_A, activityId);

    await deleteRuleRequest(adminA, ruleId);

    const through = addUtcDays(startOfUtcDay(new Date()), 40);
    await expect(ensureInfiniteRules(TENANT_A, through)).resolves.toBe(0);
    expect(await ScheduledSessionModel.countDocuments({})).toBe(0);

    const stored = await SessionRuleModel.findById(ruleId).lean();
    expect(stored!.isActive).toBe(false);
  });

  it('returns 404 for an unknown or foreign rule and enforces admin RBAC', async () => {
    const unknown = await deleteRuleRequest(adminA, new Types.ObjectId().toString());
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('RULE_NOT_FOUND');

    const foreignActivity = await seedActivity(TENANT_B);
    const foreignRule = await seedRule(TENANT_B, foreignActivity);

    const foreign = await deleteRuleRequest(adminA, foreignRule);
    expect(foreign.status).toBe(404);
    expect(foreign.body.error.code).toBe('RULE_NOT_FOUND');

    const member = await deleteRuleRequest(memberA, foreignRule);
    expect(member.status).toBe(403);

    // The foreign tenant can still delete its own rule.
    const owner = await deleteRuleRequest(adminB, foreignRule);
    expect(owner.status).toBe(200);
  });
});
