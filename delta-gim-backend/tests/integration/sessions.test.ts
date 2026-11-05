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
import { WaitlistEntryModel } from '../../src/models/waitlist-entry.js';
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
    ScheduledSessionModel.deleteMany({}),
    SessionPoolModel.deleteMany({}),
    ActivityModel.deleteMany({}),
    UserModel.deleteMany({}),
    WaitlistEntryModel.deleteMany({}),
  ]);
});

async function seedActivity(
  tenantId: string,
  overrides: { isActive?: boolean } = {},
): Promise<string> {
  const activity = await ActivityModel.create({
    tenantId: new Types.ObjectId(tenantId),
    name: 'CrossFit',
    category: 'cross',
    durationMinutes: 60,
    defaultCapacity: 20,
    ...overrides,
  });
  return String(activity._id);
}

async function seedCoach(
  tenantId: string,
  email: string,
  options: { name?: string; avatarUrl?: string } = {},
): Promise<string> {
  const coach = await UserModel.create({
    googleId: `g-${email}`,
    email,
    name: options.name ?? 'Coach',
    ...(options.avatarUrl !== undefined ? { avatarUrl: options.avatarUrl } : {}),
    tenantId: new Types.ObjectId(tenantId),
    roles: ['coach'],
    status: 'active',
  });
  return String(coach._id);
}

interface SeedSessionOptions {
  startAt?: Date;
  capacity?: number;
  bookedCount?: number;
  status?: 'scheduled' | 'cancelled';
  coachId?: string | null;
}

async function seedSession(
  tenantId: string,
  activityId: string,
  options: SeedSessionOptions = {},
): Promise<string> {
  const startAt = options.startAt ?? new Date('2026-01-05T12:00:00.000Z');
  const session = await ScheduledSessionModel.create({
    tenantId: new Types.ObjectId(tenantId),
    activityId: new Types.ObjectId(activityId),
    coachId: options.coachId ? new Types.ObjectId(options.coachId) : null,
    startAt,
    endAt: new Date(startAt.getTime() + 60 * 60_000),
    timezone: 'America/New_York',
    capacity: options.capacity ?? 20,
    bookedCount: options.bookedCount ?? 0,
    status: options.status ?? 'scheduled',
    ...(options.status === 'cancelled' ? { cancelledAt: new Date() } : {}),
    source: 'manual',
  });
  return String(session._id);
}

function createSessionRequest(session: TestSession, body: Record<string, unknown>) {
  return request(app).post('/api/sessions').set(writeHeaders(session)).send(body);
}

function generateRequest(session: TestSession, body: Record<string, unknown>) {
  return request(app).post('/api/sessions/generate').set(writeHeaders(session)).send(body);
}

const BASE_SESSION = {
  startAt: '2026-01-05T12:00:00.000Z',
  timezone: 'America/New_York',
} as const;

describe('POST /api/sessions', () => {
  it('creates a manual session inheriting the activity defaults', async () => {
    const activityId = await seedActivity(TENANT_A);

    const response = await createSessionRequest(adminA, { ...BASE_SESSION, activityId });

    expect(response.status).toBe(201);
    expect(response.body.session).toMatchObject({
      tenantId: TENANT_A,
      activityId,
      coachId: null,
      startAt: '2026-01-05T12:00:00.000Z',
      endAt: '2026-01-05T13:00:00.000Z',
      timezone: 'America/New_York',
      capacity: 20,
      bookedCount: 0,
      availableSpots: 20,
      status: 'scheduled',
      source: 'manual',
    });
  });

  it('ignores a legacy location and zone in the create payload', async () => {
    const activityId = await seedActivity(TENANT_A);

    const response = await createSessionRequest(adminA, {
      ...BASE_SESSION,
      activityId,
      location: 'Sala 1',
      zone: 'Planta baja',
    });

    expect(response.status).toBe(201);
    expect(response.body.session).not.toHaveProperty('location');
    expect(response.body.session).not.toHaveProperty('zone');
    const stored = await ScheduledSessionModel.findById(response.body.session.id).lean();
    expect(stored?.location).toBeUndefined();
    expect(stored?.zone).toBeUndefined();
  });

  it('rejects a non-IANA timezone without persisting', async () => {
    const activityId = await seedActivity(TENANT_A);

    const response = await createSessionRequest(adminA, {
      ...BASE_SESSION,
      activityId,
      timezone: 'Mars/Olympus',
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(await ScheduledSessionModel.countDocuments({})).toBe(0);
  });

  it('distinguishes a foreign activity from an inactive one', async () => {
    const foreignId = await seedActivity(TENANT_B);
    const inactiveId = await seedActivity(TENANT_A, { isActive: false });

    const foreign = await createSessionRequest(adminA, {
      ...BASE_SESSION,
      activityId: foreignId,
    });
    const inactive = await createSessionRequest(adminA, {
      ...BASE_SESSION,
      activityId: inactiveId,
    });

    expect(foreign.status).toBe(404);
    expect(foreign.body.error.code).toBe('ACTIVITY_NOT_FOUND');
    expect(inactive.status).toBe(409);
    expect(inactive.body.error.code).toBe('ACTIVITY_INACTIVE');
    expect(await ScheduledSessionModel.countDocuments({})).toBe(0);
  });

  it('accepts a same-tenant coach and rejects a foreign one', async () => {
    const activityId = await seedActivity(TENANT_A);
    const coachA = await seedCoach(TENANT_A, 'coach-a@tenant-a.test');
    const coachB = await seedCoach(TENANT_B, 'coach-b@tenant-b.test');

    const accepted = await createSessionRequest(adminA, {
      ...BASE_SESSION,
      activityId,
      coachId: coachA,
    });
    const rejected = await createSessionRequest(adminA, {
      ...BASE_SESSION,
      activityId,
      coachId: coachB,
    });

    expect(accepted.status).toBe(201);
    expect(accepted.body.session.coachId).toBe(coachA);
    expect(rejected.status).toBe(404);
    expect(rejected.body.error.code).toBe('COACH_NOT_FOUND');
  });

  it('forbids members from writing the timetable', async () => {
    const activityId = await seedActivity(TENANT_A);

    const response = await createSessionRequest(memberA, { ...BASE_SESSION, activityId });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
    expect(await ScheduledSessionModel.countDocuments({})).toBe(0);
  });

  it('rejects a duplicate occurrence tuple', async () => {
    const activityId = await seedActivity(TENANT_A);
    await seedSession(TENANT_A, activityId, {
      startAt: new Date(BASE_SESSION.startAt),
    });

    const response = await createSessionRequest(adminA, { ...BASE_SESSION, activityId });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('SESSION_CONFLICT');
  });
});

describe('POST /api/sessions/generate', () => {
  const GRID = {
    weekdays: [1, 3, 5],
    startTime: '07:00',
    timezone: 'America/New_York',
    from: '2026-01-05',
    to: '2026-02-01',
  } as const;

  it('materializes one generated session per matching weekday', async () => {
    const activityId = await seedActivity(TENANT_A);

    const response = await generateRequest(adminA, { ...GRID, activityId });

    expect(response.status).toBe(200);
    expect(response.body.created).toBe(12);
    expect(response.body.skipped).toBe(0);
    expect(response.body.sessions).toHaveLength(12);
    expect(response.body.sessions[0]).toMatchObject({
      startAt: '2026-01-05T12:00:00.000Z',
      endAt: '2026-01-05T13:00:00.000Z',
      capacity: 20,
      bookedCount: 0,
      source: 'generated',
      status: 'scheduled',
    });
    expect(response.body.sessions[0].generationKey).toBeTruthy();
    expect(await ScheduledSessionModel.countDocuments({})).toBe(12);
  });

  it('is idempotent: re-running the same rule creates nothing', async () => {
    const activityId = await seedActivity(TENANT_A);

    const first = await generateRequest(adminA, { ...GRID, activityId });
    const second = await generateRequest(adminA, { ...GRID, activityId });

    expect(first.body.created).toBe(12);
    expect(second.body.created).toBe(0);
    expect(second.body.skipped).toBe(12);
    expect(await ScheduledSessionModel.countDocuments({})).toBe(12);
  });

  it('revives a cancelled occurrence on regeneration', async () => {
    const activityId = await seedActivity(TENANT_A);

    const first = await generateRequest(adminA, { ...GRID, activityId });
    const cancelledId = first.body.sessions[0].id as string;
    await request(app).delete(`/api/sessions/${cancelledId}`).set(writeHeaders(adminA));

    const second = await generateRequest(adminA, { ...GRID, activityId });

    expect(second.body.created).toBe(0);
    expect(second.body.skipped).toBe(12);
    const stored = await ScheduledSessionModel.findById(cancelledId).lean();
    expect(stored?.status).toBe('scheduled');
    expect(stored?.cancelledAt).toBeUndefined();
  });

  it('skips exception dates', async () => {
    const activityId = await seedActivity(TENANT_A);

    const response = await generateRequest(adminA, {
      ...GRID,
      activityId,
      exceptions: ['2026-01-07'],
    });

    expect(response.body.created).toBe(11);
    expect(
      response.body.sessions.some(
        (session: { startAt: string }) => session.startAt === '2026-01-07T12:00:00.000Z',
      ),
    ).toBe(false);
  });

  it('rejects a horizon longer than 112 days without persisting', async () => {
    const activityId = await seedActivity(TENANT_A);

    const response = await generateRequest(adminA, {
      ...GRID,
      activityId,
      from: '2026-01-01',
      to: '2026-04-23',
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('RANGE_TOO_LARGE');
    expect(await ScheduledSessionModel.countDocuments({})).toBe(0);
  });

  it('rejects an invalid zone and forbids members', async () => {
    const activityId = await seedActivity(TENANT_A);

    const invalidZone = await generateRequest(adminA, {
      ...GRID,
      activityId,
      timezone: 'Mars/Olympus',
    });
    const forbidden = await generateRequest(memberA, { ...GRID, activityId });

    expect(invalidZone.status).toBe(400);
    expect(invalidZone.body.error.code).toBe('VALIDATION_ERROR');
    expect(forbidden.status).toBe(403);
    expect(await ScheduledSessionModel.countDocuments({})).toBe(0);
  });
});

describe('GET /api/sessions agenda', () => {
  it('returns in-range sessions ordered by start, hiding cancelled by default', async () => {
    const activityId = await seedActivity(TENANT_A);
    await seedSession(TENANT_A, activityId, { startAt: new Date('2026-01-12T09:00:00.000Z') });
    await seedSession(TENANT_A, activityId, { startAt: new Date('2026-01-05T12:00:00.000Z') });
    await seedSession(TENANT_A, activityId, {
      startAt: new Date('2026-01-07T12:00:00.000Z'),
      status: 'cancelled',
    });
    await seedSession(TENANT_A, activityId, { startAt: new Date('2026-03-01T12:00:00.000Z') });

    const response = await request(app)
      .get('/api/sessions?from=2026-01-01&to=2026-01-31')
      .set(readHeaders(memberA));
    const withCancelled = await request(app)
      .get('/api/sessions?from=2026-01-01&to=2026-01-31&includeCancelled=true')
      .set(readHeaders(memberA));

    expect(response.status).toBe(200);
    expect(response.body.sessions.map((session: { startAt: string }) => session.startAt)).toEqual([
      '2026-01-05T12:00:00.000Z',
      '2026-01-12T09:00:00.000Z',
    ]);
    expect(response.body.sessions[0]).toMatchObject({ bookedCount: 0, availableSpots: 20 });
    expect(withCancelled.body.sessions).toHaveLength(3);
  });

  it('enriches agenda rows with the coach identity and waiting depth', async () => {
    const activityId = await seedActivity(TENANT_A);
    const coachId = await seedCoach(TENANT_A, 'coach-enriched@tenant-a.test', {
      name: 'Coach Ana',
      avatarUrl: 'https://cdn.example.test/ana.png',
    });
    const foreignCoachId = await seedCoach(TENANT_B, 'coach-foreign@tenant-b.test', {
      name: 'Foreign Coach',
    });

    const soldOutId = await seedSession(TENANT_A, activityId, {
      startAt: new Date('2026-01-05T12:00:00.000Z'),
      coachId,
      capacity: 5,
      bookedCount: 5,
    });
    const foreignCoachSessionId = await seedSession(TENANT_A, activityId, {
      startAt: new Date('2026-01-06T12:00:00.000Z'),
      coachId: foreignCoachId,
    });

    await WaitlistEntryModel.create([
      ...Array.from({ length: 3 }, () => ({
        tenantId: new Types.ObjectId(TENANT_A),
        sessionId: new Types.ObjectId(soldOutId),
        userId: new Types.ObjectId(),
        status: 'waiting' as const,
        joinedAt: new Date('2026-01-04T12:00:00.000Z'),
      })),
      {
        tenantId: new Types.ObjectId(TENANT_A),
        sessionId: new Types.ObjectId(soldOutId),
        userId: new Types.ObjectId(),
        status: 'cancelled' as const,
        joinedAt: new Date('2026-01-04T12:00:00.000Z'),
      },
    ]);

    const response = await request(app)
      .get('/api/sessions?from=2026-01-01&to=2026-01-31')
      .set(readHeaders(memberA));

    expect(response.status).toBe(200);
    const views = response.body.sessions as {
      id: string;
      waitingCount: number;
      coach: { id: string; name: string; avatarUrl: string | null } | null;
    }[];
    const soldOut = views.find((session) => session.id === soldOutId);
    const foreignCoachSession = views.find((session) => session.id === foreignCoachSessionId);

    expect(soldOut).toMatchObject({
      waitingCount: 3,
      coach: { id: coachId, name: 'Coach Ana', avatarUrl: 'https://cdn.example.test/ana.png' },
    });
    expect(foreignCoachSession?.coach).toBeNull();
    expect(foreignCoachSession?.waitingCount).toBe(0);
  });

  it('carries the activity identity even when the activity is inactive', async () => {
    const activityId = await seedActivity(TENANT_A, { isActive: false });
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: new Date('2026-01-05T12:00:00.000Z'),
    });

    const agenda = await request(app)
      .get('/api/sessions?from=2026-01-01&to=2026-01-31')
      .set(readHeaders(memberA));
    const detail = await request(app).get(`/api/sessions/${sessionId}`).set(readHeaders(memberA));

    const expected = { id: activityId, name: 'CrossFit', category: 'cross' };
    expect(agenda.status).toBe(200);
    expect(agenda.body.sessions[0]).toMatchObject({ activityId, activity: expected });
    expect(detail.status).toBe(200);
    expect(detail.body.session).toMatchObject({ activityId, activity: expected });
  });

  it('keeps the enriched single-session read consistent with the agenda', async () => {
    const activityId = await seedActivity(TENANT_A);
    const coachId = await seedCoach(TENANT_A, 'coach-detail@tenant-a.test', { name: 'Coach Bea' });
    const sessionId = await seedSession(TENANT_A, activityId, {
      coachId,
      capacity: 1,
      bookedCount: 1,
    });

    await WaitlistEntryModel.create({
      tenantId: new Types.ObjectId(TENANT_A),
      sessionId: new Types.ObjectId(sessionId),
      userId: new Types.ObjectId(),
      status: 'waiting',
      joinedAt: new Date('2026-01-04T12:00:00.000Z'),
    });

    const response = await request(app).get(`/api/sessions/${sessionId}`).set(readHeaders(memberA));

    expect(response.status).toBe(200);
    expect(response.body.session).toMatchObject({
      id: sessionId,
      waitingCount: 1,
      coach: { id: coachId, name: 'Coach Bea', avatarUrl: null },
    });
  });

  it('requires both bounds and caps the window at 92 days', async () => {
    const missing = await request(app)
      .get('/api/sessions?from=2026-01-01')
      .set(readHeaders(memberA));
    const oversized = await request(app)
      .get('/api/sessions?from=2026-01-01&to=2026-04-03')
      .set(readHeaders(memberA));
    const invalidDate = await request(app)
      .get('/api/sessions?from=2026-02-31&to=2026-03-01')
      .set(readHeaders(memberA));
    const inverted = await request(app)
      .get('/api/sessions?from=2026-02-01&to=2026-01-01')
      .set(readHeaders(memberA));

    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('VALIDATION_ERROR');
    expect(oversized.status).toBe(400);
    expect(oversized.body.error.code).toBe('RANGE_TOO_LARGE');
    expect(invalidDate.status).toBe(400);
    expect(invalidDate.body.error.code).toBe('VALIDATION_ERROR');
    expect(inverted.status).toBe(400);
    expect(inverted.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('filters by activity and coach and ignores a spoofed tenant header', async () => {
    const activityA = await seedActivity(TENANT_A);
    const activityB = await seedActivity(TENANT_A);
    const coach = await seedCoach(TENANT_A, 'coach-filter@tenant-a.test');
    await seedSession(TENANT_A, activityA, { coachId: coach });
    await seedSession(TENANT_A, activityB);
    await seedSession(TENANT_B, activityA);

    const byActivity = await request(app)
      .get(`/api/sessions?from=2026-01-01&to=2026-01-31&activityId=${activityA}`)
      .set(readHeaders(memberA))
      .set('x-tenant-id', TENANT_B);
    const byCoach = await request(app)
      .get(`/api/sessions?from=2026-01-01&to=2026-01-31&coachId=${coach}`)
      .set(readHeaders(memberA));

    expect(byActivity.body.sessions).toHaveLength(1);
    expect(byActivity.body.sessions[0]).toMatchObject({
      tenantId: TENANT_A,
      activityId: activityA,
    });
    expect(byCoach.body.sessions).toHaveLength(1);
    expect(byCoach.body.sessions[0].coachId).toBe(coach);
  });

  it('does not enumerate a session owned by another tenant', async () => {
    const activityB = await seedActivity(TENANT_B);
    const sessionB = await seedSession(TENANT_B, activityB);

    const response = await request(app).get(`/api/sessions/${sessionB}`).set(readHeaders(adminA));

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('SESSION_NOT_FOUND');
  });
});

describe('PATCH /api/sessions/:id', () => {
  it('recomputes endAt when the start instant moves', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId);

    const response = await request(app)
      .patch(`/api/sessions/${sessionId}`)
      .set(writeHeaders(receptionA))
      .send({ startAt: '2026-01-06T15:00:00.000Z' });

    expect(response.status).toBe(200);
    expect(response.body.session).toMatchObject({
      startAt: '2026-01-06T15:00:00.000Z',
      endAt: '2026-01-06T16:00:00.000Z',
    });
  });

  it('refuses to lower capacity below the booked count', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 5, bookedCount: 4 });

    const rejected = await request(app)
      .patch(`/api/sessions/${sessionId}`)
      .set(writeHeaders(adminA))
      .send({ capacity: 3 });
    const accepted = await request(app)
      .patch(`/api/sessions/${sessionId}`)
      .set(writeHeaders(adminA))
      .send({ capacity: 5 });

    expect(rejected.status).toBe(409);
    expect(rejected.body.error.code).toBe('CAPACITY_BELOW_BOOKED');
    expect((await ScheduledSessionModel.findById(sessionId).lean())?.capacity).toBe(5);
    expect(accepted.status).toBe(200);
  });

  it('forbids members from patching a session', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId);

    const response = await request(app)
      .patch(`/api/sessions/${sessionId}`)
      .set(writeHeaders(memberA))
      .send({ capacity: 10 });

    expect(response.status).toBe(403);
  });
});

describe('DELETE /api/sessions/:id', () => {
  it('cancels instead of removing and keeps the slot unless opted in', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId);

    const response = await request(app)
      .delete(`/api/sessions/${sessionId}`)
      .set(writeHeaders(adminA))
      .send({ cancellationReason: 'Coach unavailable' });
    const again = await request(app).delete(`/api/sessions/${sessionId}`).set(writeHeaders(adminA));

    expect(response.status).toBe(204);
    expect(again.status).toBe(204);

    const stored = await ScheduledSessionModel.findById(sessionId).lean();
    expect(stored?.status).toBe('cancelled');
    expect(stored?.cancelledAt).toBeInstanceOf(Date);
    expect(stored?.cancellationReason).toBe('Coach unavailable');

    const hidden = await request(app)
      .get('/api/sessions?from=2026-01-01&to=2026-01-31')
      .set(readHeaders(memberA));
    const visible = await request(app)
      .get('/api/sessions?from=2026-01-01&to=2026-01-31&includeCancelled=true')
      .set(readHeaders(memberA));

    expect(hidden.body.sessions).toHaveLength(0);
    expect(visible.body.sessions).toHaveLength(1);
    expect(visible.body.sessions[0].status).toBe('cancelled');
  });

  it('returns 404 when cancelling a session from another tenant', async () => {
    const activityB = await seedActivity(TENANT_B);
    const sessionB = await seedSession(TENANT_B, activityB);

    const response = await request(app)
      .delete(`/api/sessions/${sessionB}`)
      .set(writeHeaders(adminA));

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('SESSION_NOT_FOUND');
  });
});
