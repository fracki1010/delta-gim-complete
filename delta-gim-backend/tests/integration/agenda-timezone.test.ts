import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { ActivityModel } from '../../src/models/activity.js';
import { ScheduledSessionModel } from '../../src/models/scheduled-session.js';
import { SessionPoolModel } from '../../src/models/session-pool.js';
import { TenantSettingsModel } from '../../src/models/tenant-settings.js';
import { UserModel } from '../../src/models/user.js';
import { createSession, readHeaders, writeHeaders, type TestSession } from '../helpers/session.js';
import { seedActivity, TENANT_A } from '../helpers/booking-fixtures.js';

const app = buildApp({ apiBasePath: '/api' });

let mongo: MongoMemoryServer;
let memberA: TestSession;
let adminA: TestSession;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
  await Promise.all([
    ActivityModel.init(),
    ScheduledSessionModel.init(),
    SessionPoolModel.init(),
    TenantSettingsModel.init(),
    UserModel.init(),
  ]);

  memberA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6fa21',
    email: 'member-tz@tenant-a.test',
    name: 'Member TZ',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  adminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6fa22',
    email: 'admin-tz@tenant-a.test',
    name: 'Admin TZ',
    tenantId: TENANT_A,
    roles: ['admin'],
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
    TenantSettingsModel.deleteMany({}),
  ]);
});

async function seedSessionAt(
  startAt: string,
  extra: Record<string, unknown> = {},
): Promise<string> {
  const activityId = await seedActivity(TENANT_A);
  const session = await ScheduledSessionModel.create({
    tenantId: new Types.ObjectId(TENANT_A),
    activityId: new Types.ObjectId(activityId),
    coachId: null,
    startAt: new Date(startAt),
    endAt: new Date(Date.parse(startAt) + 60 * 60_000),
    timezone: 'America/Argentina/Buenos_Aires',
    capacity: 10,
    bookedCount: 0,
    status: 'scheduled',
    source: 'manual',
    ...extra,
  });
  return String(session._id);
}

function listRequest(from: string, to: string, extra = '') {
  return request(app).get(`/api/sessions?from=${from}&to=${to}${extra}`).set(readHeaders(memberA));
}

describe('agenda date-only bounds in the tenant zone', () => {
  it('returns a late class under its local day and hides the previous night', async () => {
    // 2026-06-11T01:00Z is 22:00 in Buenos Aires (UTC-3) on 2026-06-10.
    const late = await seedSessionAt('2026-06-11T01:00:00.000Z');
    // 2026-06-10T02:00Z is 23:00 on 2026-06-09: the previous night must not leak in.
    const previousNight = await seedSessionAt('2026-06-10T02:00:00.000Z');
    // 2026-06-11T02:30Z is 23:30 on 2026-06-10: still the selected day.
    const lastMinute = await seedSessionAt('2026-06-11T02:30:00.000Z');

    const response = await listRequest('2026-06-10', '2026-06-10');

    expect(response.status).toBe(200);
    expect(response.body.sessions.map((session: { id: string }) => session.id)).toEqual([
      late,
      lastMinute,
    ]);
    expect(
      response.body.sessions.some((session: { id: string }) => session.id === previousNight),
    ).toBe(false);
  });

  it('honours an explicit timezone override', async () => {
    // 2026-06-11T01:00Z is 2026-06-10 22:00 in Buenos Aires but 2026-06-11 in UTC.
    const late = await seedSessionAt('2026-06-11T01:00:00.000Z');

    const utcWindow = await listRequest('2026-06-10', '2026-06-10', '&timezone=UTC');
    const gymWindow = await listRequest('2026-06-10', '2026-06-10');

    expect(utcWindow.body.sessions).toHaveLength(0);
    expect(gymWindow.body.sessions.map((session: { id: string }) => session.id)).toEqual([late]);
  });

  it('stays correct across a DST transition', async () => {
    await TenantSettingsModel.create({
      tenantId: new Types.ObjectId(TENANT_A),
      timezone: 'America/New_York',
    });
    // 2026-03-08 is the US spring-forward day: the day is 23 hours long.
    const localLate = await seedSessionAt('2026-03-09T02:30:00.000Z'); // 22:30 EDT
    const localLastMinute = await seedSessionAt('2026-03-09T03:59:00.000Z'); // 23:59 EDT
    const nextDay = await seedSessionAt('2026-03-09T04:00:00.000Z'); // 00:00 EDT on the 9th
    const previousDay = await seedSessionAt('2026-03-08T04:30:00.000Z'); // 23:30 EST on the 7th

    const response = await listRequest('2026-03-08', '2026-03-08');

    expect(response.status).toBe(200);
    expect(response.body.sessions.map((session: { id: string }) => session.id)).toEqual([
      localLate,
      localLastMinute,
    ]);
    expect(
      response.body.sessions.some(
        (session: { id: string }) => session.id === nextDay || session.id === previousDay,
      ),
    ).toBe(false);
  });

  it('caps the window at 92 local days', async () => {
    // 2026-01-01 through 2026-04-02 is exactly 92 calendar days; one more day fails.
    const accepted = await listRequest('2026-01-01', '2026-04-02');
    const rejected = await listRequest('2026-01-01', '2026-04-03');

    expect(accepted.status).toBe(200);
    expect(rejected.status).toBe(400);
    expect(rejected.body.error.code).toBe('RANGE_TOO_LARGE');
  });
});

describe('suspend date-only bounds in the tenant zone', () => {
  it('cancels exactly the selected local day', async () => {
    const late = await seedSessionAt('2026-06-11T01:00:00.000Z'); // 22:00 local on the 10th
    const previousNight = await seedSessionAt('2026-06-10T02:00:00.000Z'); // 23:00 local on the 9th
    const nextMorning = await seedSessionAt('2026-06-11T12:00:00.000Z'); // 09:00 local on the 11th

    const response = await request(app)
      .post('/api/sessions/suspend')
      .set(writeHeaders(adminA))
      .send({ from: '2026-06-10', to: '2026-06-10' });

    expect(response.status).toBe(200);
    expect(response.body.sessionIds).toEqual([late]);
    expect((await ScheduledSessionModel.findById(late).lean())?.status).toBe('cancelled');
    expect((await ScheduledSessionModel.findById(previousNight).lean())?.status).toBe('scheduled');
    expect((await ScheduledSessionModel.findById(nextMorning).lean())?.status).toBe('scheduled');
  });
});
