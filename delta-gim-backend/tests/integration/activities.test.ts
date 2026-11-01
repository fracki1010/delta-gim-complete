import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { ActivityModel } from '../../src/models/activity.js';
import { ScheduledSessionModel } from '../../src/models/scheduled-session.js';
import { SessionPoolModel } from '../../src/models/session-pool.js';
import { UserModel } from '../../src/models/user.js';
import { createSession, readHeaders, writeHeaders, type TestSession } from '../helpers/session.js';

const TENANT_A = '64b7f0c2f1a2b3c4d5e6f701';
const TENANT_B = '64b7f0c2f1a2b3c4d5e6f702';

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
    ScheduledSessionModel.init(),
    SessionPoolModel.init(),
    UserModel.init(),
  ]);

  adminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f711',
    email: 'admin@tenant-a.test',
    name: 'Admin A',
    tenantId: TENANT_A,
    roles: ['admin'],
  });
  memberA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f712',
    email: 'member@tenant-a.test',
    name: 'Member A',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  receptionA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f713',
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
  await Promise.all([
    ActivityModel.deleteMany({}),
    ScheduledSessionModel.deleteMany({}),
    SessionPoolModel.deleteMany({}),
    UserModel.deleteMany({}),
  ]);
});

const BASE_ACTIVITY = {
  name: 'CrossFit',
  category: 'cross',
  durationMinutes: 60,
  defaultCapacity: 12,
} as const;

function postActivity(session: TestSession, body: Record<string, unknown> = {}) {
  return request(app)
    .post('/api/activities')
    .set(writeHeaders(session))
    .send({ ...BASE_ACTIVITY, ...body });
}

async function seedActivity(
  tenantId: string,
  overrides: { name?: string; isActive?: boolean; defaultCoachId?: string } = {},
): Promise<string> {
  const activity = await ActivityModel.create({
    tenantId: new Types.ObjectId(tenantId),
    ...BASE_ACTIVITY,
    ...overrides,
  });
  return String(activity._id);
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

interface SeedSessionOptions {
  startAt: Date;
  status?: 'scheduled' | 'cancelled';
  capacity?: number;
  bookedCount?: number;
}

async function seedSession(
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
    bookedCount: options.bookedCount ?? 0,
    status: options.status ?? 'scheduled',
    ...(options.status === 'cancelled' ? { cancelledAt: new Date() } : {}),
    source: 'manual',
  });
  return String(session._id);
}

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

function future(offsetMs: number): Date {
  return new Date(Date.now() + offsetMs);
}

function getSchedule(session: TestSession, activityId: string, query = '') {
  return request(app)
    .get(`/api/activities/${activityId}/schedule${query}`)
    .set(readHeaders(session));
}

describe('POST /api/activities', () => {
  it('creates a template for the token tenant', async () => {
    const response = await postActivity(adminA);

    expect(response.status).toBe(201);
    expect(response.body.activity).toMatchObject({
      tenantId: TENANT_A,
      name: 'CrossFit',
      category: 'cross',
      durationMinutes: 60,
      defaultCapacity: 12,
      defaultCoachId: null,
      creditCost: null,
      isActive: true,
    });
  });

  it('ignores a legacy location and zone in the create payload', async () => {
    const response = await postActivity(adminA, { location: 'Sala 1', zone: 'Planta baja' });

    expect(response.status).toBe(201);
    expect(response.body.activity).not.toHaveProperty('location');
    expect(response.body.activity).not.toHaveProperty('zone');
    const stored = await ActivityModel.findById(response.body.activity.id).lean();
    expect(stored?.location).toBeUndefined();
    expect(stored?.zone).toBeUndefined();
  });

  it('accepts a per-activity credit cost and rejects out-of-range values', async () => {
    const priced = await postActivity(adminA, { creditCost: 3 });
    const zero = await postActivity(adminA, { name: 'Free', creditCost: 0 });
    const tooHigh = await postActivity(adminA, { name: 'Steep', creditCost: 51 });
    const fractional = await postActivity(adminA, { name: 'Half', creditCost: 1.5 });

    expect(priced.status).toBe(201);
    expect(priced.body.activity.creditCost).toBe(3);
    expect(zero.status).toBe(400);
    expect(tooHigh.status).toBe(400);
    expect(fractional.status).toBe(400);
  });

  it('accepts every catalog category', async () => {
    for (const category of ['strength', 'cardio', 'functional', 'flexibility'] as const) {
      const response = await postActivity(adminA, { category, name: `Plantilla ${category}` });

      expect(response.status).toBe(201);
      expect(response.body.activity.category).toBe(category);
    }

    expect(await ActivityModel.countDocuments({})).toBe(4);
  });

  it('rejects out-of-domain values without persisting', async () => {
    const response = await postActivity(adminA, { category: 'yoga', durationMinutes: 0 });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(await ActivityModel.countDocuments({})).toBe(0);
  });

  it('rejects an unknown category on its own', async () => {
    const response = await postActivity(adminA, { category: 'yoga' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(await ActivityModel.countDocuments({})).toBe(0);
  });

  it('forbids members from writing the catalog', async () => {
    const response = await postActivity(memberA);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
    expect(await ActivityModel.countDocuments({})).toBe(0);
  });
});

describe('GET /api/activities', () => {
  it('hides inactive templates from members but not from staff', async () => {
    await seedActivity(TENANT_A, { name: 'Active' });
    await seedActivity(TENANT_A, { name: 'Retired', isActive: false });

    const memberDefault = await request(app).get('/api/activities').set(readHeaders(memberA));
    const memberInactive = await request(app)
      .get('/api/activities?includeInactive=true')
      .set(readHeaders(memberA));
    const staffInactive = await request(app)
      .get('/api/activities?includeInactive=true')
      .set(readHeaders(receptionA));

    expect(memberDefault.status).toBe(200);
    expect(memberDefault.body.activities).toHaveLength(1);
    expect(memberInactive.body.activities).toHaveLength(1);
    expect(staffInactive.body.activities).toHaveLength(2);
  });

  it('ignores a spoofed tenant header', async () => {
    await seedActivity(TENANT_A, { name: 'Owned by A' });
    await seedActivity(TENANT_B, { name: 'Owned by B' });

    const response = await request(app)
      .get('/api/activities')
      .set(readHeaders(memberA))
      .set('x-tenant-id', TENANT_B);

    expect(response.status).toBe(200);
    expect(response.body.activities).toHaveLength(1);
    expect(response.body.activities[0]).toMatchObject({ tenantId: TENANT_A, name: 'Owned by A' });
  });

  it('returns 404 for an activity owned by another tenant', async () => {
    const activityId = await seedActivity(TENANT_B);

    const response = await request(app)
      .get(`/api/activities/${activityId}`)
      .set(readHeaders(adminA));

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('ACTIVITY_NOT_FOUND');
  });
});

describe('PATCH and DELETE /api/activities', () => {
  it('patches only the supplied fields', async () => {
    const created = await postActivity(adminA, { color: '#112233', creditCost: 2 });
    const activityId = created.body.activity.id as string;

    const response = await request(app)
      .patch(`/api/activities/${activityId}`)
      .set(writeHeaders(adminA))
      .send({ name: 'CrossFit Open' });

    expect(response.status).toBe(200);
    expect(response.body.activity).toMatchObject({
      id: activityId,
      name: 'CrossFit Open',
      defaultCapacity: 12,
      color: '#112233',
      creditCost: 2,
      isActive: true,
    });
  });

  it('clears a credit cost back to the tenant default with null', async () => {
    const created = await postActivity(adminA, { creditCost: 4 });
    const activityId = created.body.activity.id as string;

    const response = await request(app)
      .patch(`/api/activities/${activityId}`)
      .set(writeHeaders(adminA))
      .send({ creditCost: null });

    expect(response.status).toBe(200);
    expect(response.body.activity.creditCost).toBeNull();
  });

  it('soft-deletes, preserves the document, and is idempotent', async () => {
    const created = await postActivity(adminA);
    const activityId = created.body.activity.id as string;

    const first = await request(app)
      .delete(`/api/activities/${activityId}`)
      .set(writeHeaders(adminA));
    const second = await request(app)
      .delete(`/api/activities/${activityId}`)
      .set(writeHeaders(adminA));

    expect(first.status).toBe(204);
    expect(second.status).toBe(204);

    const stored = await ActivityModel.findById(activityId).lean();
    expect(stored).not.toBeNull();
    expect(stored?.isActive).toBe(false);
  });

  it('rejects a default coach from another tenant', async () => {
    const coachA = await seedCoach(TENANT_A, 'coach-a@tenant-a.test');
    const coachB = await seedCoach(TENANT_B, 'coach-b@tenant-b.test');

    const accepted = await postActivity(adminA, { defaultCoachId: coachA });
    const rejected = await postActivity(adminA, { defaultCoachId: coachB });

    expect(accepted.status).toBe(201);
    expect(accepted.body.activity.defaultCoachId).toBe(coachA);
    expect(rejected.status).toBe(404);
    expect(rejected.body.error.code).toBe('COACH_NOT_FOUND');
  });
});

describe('GET /api/activities/:id/schedule', () => {
  interface ScheduleResponse {
    activity: { id: string; tenantId: string; name: string };
    coach: { id: string; name: string } | null;
    sessions: {
      id: string;
      activityId: string;
      startAt: string;
      status: string;
      availableSpots: number;
    }[];
    nextSessionAt: string | null;
  }

  it('returns the activity, its coach, and upcoming sessions in start order', async () => {
    const coachId = await seedCoach(TENANT_A, 'coach-schedule@tenant-a.test');
    const activityId = await seedActivity(TENANT_A, {
      name: 'CrossFit AM',
      defaultCoachId: coachId,
    });
    const laterSession = await seedSession(TENANT_A, activityId, {
      startAt: future(2 * DAY_MS),
    });
    const soonSession = await seedSession(TENANT_A, activityId, { startAt: future(HOUR_MS) });

    const response = await getSchedule(memberA, activityId);
    const body = response.body as ScheduleResponse;

    expect(response.status).toBe(200);
    expect(body.activity).toMatchObject({
      id: activityId,
      tenantId: TENANT_A,
      name: 'CrossFit AM',
    });
    expect(body.coach).toEqual({ id: coachId, name: 'Coach' });
    expect(body.sessions.map((session) => session.id)).toEqual([soonSession, laterSession]);
    expect(body.sessions.every((session) => session.activityId === activityId)).toBe(true);
    expect(body.sessions[0]?.availableSpots).toBe(10);
    expect(body.nextSessionAt).toBe(body.sessions[0]?.startAt);
  });

  it('reports a null coach when the activity has no default coach', async () => {
    const activityId = await seedActivity(TENANT_A);

    const response = await getSchedule(memberA, activityId);
    const body = response.body as ScheduleResponse;

    expect(response.status).toBe(200);
    expect(body.coach).toBeNull();
  });

  it('excludes past, cancelled, and other-activity sessions', async () => {
    const activityId = await seedActivity(TENANT_A);
    const otherActivityId = await seedActivity(TENANT_A, { name: 'Yoga' });
    const upcoming = await seedSession(TENANT_A, activityId, { startAt: future(DAY_MS) });
    await seedSession(TENANT_A, activityId, { startAt: future(-DAY_MS) });
    await seedSession(TENANT_A, activityId, {
      startAt: future(HOUR_MS),
      status: 'cancelled',
    });
    await seedSession(TENANT_A, otherActivityId, { startAt: future(HOUR_MS) });

    const response = await getSchedule(memberA, activityId);
    const body = response.body as ScheduleResponse;

    expect(response.status).toBe(200);
    expect(body.sessions.map((session) => session.id)).toEqual([upcoming]);
    expect(body.nextSessionAt).toBe(body.sessions[0]?.startAt);
  });

  it('returns a null nextSessionAt when nothing is upcoming', async () => {
    const activityId = await seedActivity(TENANT_A);
    await seedSession(TENANT_A, activityId, { startAt: future(-HOUR_MS) });

    const response = await getSchedule(memberA, activityId);
    const body = response.body as ScheduleResponse;

    expect(response.status).toBe(200);
    expect(body.sessions).toEqual([]);
    expect(body.nextSessionAt).toBeNull();
  });

  it('defaults to a 28-day window', async () => {
    const activityId = await seedActivity(TENANT_A);
    const inWindow = await seedSession(TENANT_A, activityId, { startAt: future(20 * DAY_MS) });
    await seedSession(TENANT_A, activityId, { startAt: future(30 * DAY_MS) });

    const response = await getSchedule(memberA, activityId);
    const body = response.body as ScheduleResponse;

    expect(response.status).toBe(200);
    expect(body.sessions.map((session) => session.id)).toEqual([inWindow]);
  });

  it('rejects days outside 1..56 and accepts a custom window', async () => {
    const activityId = await seedActivity(TENANT_A);

    const zero = await getSchedule(memberA, activityId, '?days=0');
    const tooLong = await getSchedule(memberA, activityId, '?days=57');
    const fractional = await getSchedule(memberA, activityId, '?days=1.5');
    const accepted = await getSchedule(memberA, activityId, '?days=42');

    expect(zero.status).toBe(400);
    expect(zero.body.error.code).toBe('VALIDATION_ERROR');
    expect(tooLong.status).toBe(400);
    expect(tooLong.body.error.code).toBe('VALIDATION_ERROR');
    expect(fractional.status).toBe(400);
    expect(fractional.body.error.code).toBe('VALIDATION_ERROR');
    expect(accepted.status).toBe(200);
  });

  it('serves every authenticated role in the token tenant', async () => {
    const activityId = await seedActivity(TENANT_A);

    const asAdmin = await getSchedule(adminA, activityId);
    const asMember = await getSchedule(memberA, activityId);
    const asReception = await getSchedule(receptionA, activityId);

    expect(asAdmin.status).toBe(200);
    expect(asMember.status).toBe(200);
    expect(asReception.status).toBe(200);
  });

  it('returns 404 for an unknown or foreign-tenant activity', async () => {
    const missingId = new Types.ObjectId().toString();
    const foreignId = await seedActivity(TENANT_B);
    await seedSession(TENANT_B, foreignId, { startAt: future(HOUR_MS) });

    const missing = await getSchedule(memberA, missingId);
    const foreign = await getSchedule(memberA, foreignId);

    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('ACTIVITY_NOT_FOUND');
    expect(foreign.status).toBe(404);
    expect(foreign.body.error.code).toBe('ACTIVITY_NOT_FOUND');
  });
});
