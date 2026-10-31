import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { ActivityModel } from '../../src/models/activity.js';
import { ScheduledSessionModel } from '../../src/models/scheduled-session.js';
import { SessionPoolModel } from '../../src/models/session-pool.js';
import { SessionRuleModel } from '../../src/models/session-rule.js';
import { UserModel } from '../../src/models/user.js';
import {
  addUtcDays,
  endOfUtcMonth,
  ensureInfiniteRules,
  startOfUtcDay,
  utcDateToDateOnly,
} from '../../src/modules/sessions/session-rules.js';
import { createSession, readHeaders, writeHeaders, type TestSession } from '../helpers/session.js';

const TENANT_A = '64b7f0c2f1a2b3c4d5e6f701';
const TENANT_B = '64b7f0c2f1a2b3c4d5e6f702';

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
    ScheduledSessionModel.init(),
    SessionPoolModel.init(),
    SessionRuleModel.init(),
    UserModel.init(),
  ]);

  adminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f711',
    email: 'admin@tenant-a.test',
    name: 'Admin A',
    tenantId: TENANT_A,
    roles: ['admin'],
  });
  adminB = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f721',
    email: 'admin@tenant-b.test',
    name: 'Admin B',
    tenantId: TENANT_B,
    roles: ['admin'],
  });
  memberA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f712',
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
  await Promise.all([
    ScheduledSessionModel.deleteMany({}),
    SessionPoolModel.deleteMany({}),
    ActivityModel.deleteMany({}),
    SessionRuleModel.deleteMany({}),
    UserModel.deleteMany({}),
  ]);
});

/** Today's UTC date as `YYYY-MM-DD`. */
function today(): Date {
  return startOfUtcDay(new Date());
}

function dateOnly(date: Date): string {
  return utcDateToDateOnly(date);
}

async function seedActivity(tenantId: string): Promise<string> {
  const activity = await ActivityModel.create({
    tenantId: new Types.ObjectId(tenantId),
    name: 'CrossFit',
    category: 'cross',
    durationMinutes: 60,
    defaultCapacity: 20,
  });
  return String(activity._id);
}

function generateRequest(session: TestSession, body: Record<string, unknown>) {
  return request(app).post('/api/sessions/generate').set(writeHeaders(session)).send(body);
}

const GRID = {
  weekdays: [1, 2, 3, 4, 5, 6, 7],
  startTime: '10:00',
  timezone: 'America/New_York',
} as const;

describe('POST /api/sessions/generate without `to`', () => {
  it('stores an infinite rule and materializes the current month only', async () => {
    const activityId = await seedActivity(TENANT_A);

    const response = await generateRequest(adminA, {
      ...GRID,
      activityId,
      from: dateOnly(today()),
    });

    expect(response.status).toBe(200);
    expect(response.body.created).toBeGreaterThan(0);
    expect(response.body.sessions.every((session: { ruleId?: string }) => session.ruleId)).toBe(
      true,
    );

    const rule = await SessionRuleModel.findOne({}).lean();
    expect(rule).not.toBeNull();
    expect(rule).toMatchObject({
      tenantId: new Types.ObjectId(TENANT_A),
      activityId: new Types.ObjectId(activityId),
      endsOn: null,
      isActive: true,
    });
    expect(dateOnly(rule!.materializedThrough!)).toBe(dateOnly(endOfUtcMonth(today())));

    const lastMaterialized = await ScheduledSessionModel.findOne({}).sort({ startAt: -1 }).lean();
    expect(lastMaterialized!.startAt.getTime()).toBeLessThanOrEqual(
      endOfUtcMonth(today()).getTime() + 86_400_000,
    );
  });

  it('rejects an infinite rule that starts before today', async () => {
    const activityId = await seedActivity(TENANT_A);

    const response = await generateRequest(adminA, {
      ...GRID,
      activityId,
      from: dateOnly(addUtcDays(today(), -1)),
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(await SessionRuleModel.countDocuments({})).toBe(0);
    expect(await ScheduledSessionModel.countDocuments({})).toBe(0);
  });
});

describe('rolling materialization on agenda reads', () => {
  it('materializes the next month idempotently', async () => {
    const activityId = await seedActivity(TENANT_A);
    await generateRequest(adminA, { ...GRID, activityId, from: dateOnly(today()) });

    const afterGenerate = await ScheduledSessionModel.countDocuments({});
    const ruleAfterGenerate = await SessionRuleModel.findOne({}).lean();
    expect(ruleAfterGenerate!.materializedThrough).not.toBeNull();

    const from = dateOnly(today());
    const to = dateOnly(addUtcDays(today(), 40));
    const firstRead = await request(app)
      .get(`/api/sessions?from=${from}&to=${to}`)
      .set(readHeaders(memberA));
    const afterFirstRead = await ScheduledSessionModel.countDocuments({});
    const ruleAfterFirstRead = await SessionRuleModel.findOne({}).lean();

    expect(firstRead.status).toBe(200);
    expect(afterFirstRead).toBeGreaterThan(afterGenerate);
    expect(ruleAfterFirstRead!.materializedThrough!.getTime()).toBeGreaterThan(
      ruleAfterGenerate!.materializedThrough!.getTime(),
    );

    const secondRead = await request(app)
      .get(`/api/sessions?from=${from}&to=${to}`)
      .set(readHeaders(memberA));
    const afterSecondRead = await ScheduledSessionModel.countDocuments({});

    expect(secondRead.status).toBe(200);
    expect(afterSecondRead).toBe(afterFirstRead);
  });

  it('respects the 112-day generator guard per run', async () => {
    const activityId = await seedActivity(TENANT_A);
    const startsOn = addUtcDays(today(), -300);

    const rule = await SessionRuleModel.create({
      tenantId: new Types.ObjectId(TENANT_A),
      activityId: new Types.ObjectId(activityId),
      coachId: null,
      weekdays: [1, 2, 3, 4, 5, 6, 7],
      startTime: '10:00',
      durationMinutes: 60,
      capacity: 10,
      timezone: 'America/New_York',
      startsOn,
      endsOn: null,
      exceptions: [],
      materializedThrough: startsOn,
      isActive: true,
      ruleKey: 'guard-test',
    });

    await expect(ensureInfiniteRules(TENANT_A, today())).resolves.toBe(112);

    const updated = await SessionRuleModel.findById(rule._id).lean();
    // from = cursor + 1 day, to = from + 111 days -> 112 inclusive days.
    expect(updated!.materializedThrough!.getTime()).toBe(addUtcDays(startsOn, 112).getTime());
    expect(await ScheduledSessionModel.countDocuments({ ruleId: rule._id })).toBe(112);
  });
});

describe('finite generation stays finite', () => {
  it('stores a finite rule and never rolls it forward', async () => {
    const activityId = await seedActivity(TENANT_A);
    const from = dateOnly(today());
    const to = dateOnly(addUtcDays(today(), 6));

    const generated = await generateRequest(adminA, { ...GRID, activityId, from, to });
    expect(generated.status).toBe(200);
    expect(generated.body.created).toBe(7);

    const rule = await SessionRuleModel.findOne({}).lean();
    expect(rule).toMatchObject({ startsOn: addUtcDays(today(), 0), isActive: true });
    expect(dateOnly(rule!.endsOn!)).toBe(to);

    const afterGenerate = await ScheduledSessionModel.countDocuments({});

    await request(app)
      .get(`/api/sessions?from=${from}&to=${dateOnly(addUtcDays(today(), 40))}`)
      .set(readHeaders(memberA));

    expect(await ScheduledSessionModel.countDocuments({})).toBe(afterGenerate);
  });
});

describe('GET and DELETE /api/sessions/rules', () => {
  it('lists active rules and deactivates one without removing sessions', async () => {
    const activityId = await seedActivity(TENANT_A);
    await generateRequest(adminA, { ...GRID, activityId, from: dateOnly(today()) });

    const list = await request(app).get('/api/sessions/rules').set(readHeaders(adminA));
    expect(list.status).toBe(200);
    expect(list.body.rules).toHaveLength(1);
    const ruleId = list.body.rules[0].id as string;
    expect(list.body.rules[0]).toMatchObject({ activityId, endsOn: null, isActive: true });

    const removed = await request(app)
      .delete(`/api/sessions/rules/${ruleId}`)
      .set(writeHeaders(adminA));
    expect(removed.status).toBe(204);

    const sessionsBefore = await ScheduledSessionModel.countDocuments({});
    expect(sessionsBefore).toBeGreaterThan(0);

    const from = dateOnly(today());
    const to = dateOnly(addUtcDays(today(), 40));
    await request(app).get(`/api/sessions?from=${from}&to=${to}`).set(readHeaders(memberA));

    expect(await ScheduledSessionModel.countDocuments({})).toBe(sessionsBefore);
    const inactive = await SessionRuleModel.findById(ruleId).lean();
    expect(inactive!.isActive).toBe(false);
    expect(inactive!.materializedThrough!.getTime()).toBeLessThanOrEqual(
      endOfUtcMonth(today()).getTime(),
    );

    const after = await request(app).get('/api/sessions/rules').set(readHeaders(adminA));
    expect(after.body.rules).toHaveLength(0);
  });

  it('enforces admin RBAC and tenant isolation', async () => {
    const activityId = await seedActivity(TENANT_A);
    await generateRequest(adminA, { ...GRID, activityId, from: dateOnly(today()) });
    const rule = await SessionRuleModel.findOne({}).lean();

    const memberList = await request(app).get('/api/sessions/rules').set(readHeaders(memberA));
    const memberDelete = await request(app)
      .delete(`/api/sessions/rules/${rule!._id}`)
      .set(writeHeaders(memberA));
    const foreignList = await request(app).get('/api/sessions/rules').set(readHeaders(adminB));
    const foreignDelete = await request(app)
      .delete(`/api/sessions/rules/${rule!._id}`)
      .set(writeHeaders(adminB));

    expect(memberList.status).toBe(403);
    expect(memberDelete.status).toBe(403);
    expect(foreignList.status).toBe(200);
    expect(foreignList.body.rules).toHaveLength(0);
    expect(foreignDelete.status).toBe(404);
    expect(foreignDelete.body.error.code).toBe('RULE_NOT_FOUND');
  });
});
