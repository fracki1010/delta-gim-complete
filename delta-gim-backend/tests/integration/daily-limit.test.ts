import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { ActivityModel } from '../../src/models/activity.js';
import { BookingModel } from '../../src/models/booking.js';
import { ScheduledSessionModel } from '../../src/models/scheduled-session.js';
import { TenantSettingsModel } from '../../src/models/tenant-settings.js';
import { UserModel } from '../../src/models/user.js';
import { WaitlistEntryModel } from '../../src/models/waitlist-entry.js';
import { createSession, writeHeaders, type TestSession } from '../helpers/session.js';
import {
  clearBookingData,
  seedActivity,
  seedPass,
  seedSession,
  TENANT_A,
} from '../helpers/booking-fixtures.js';

const app = buildApp({ apiBasePath: '/api' });
const HOUR = 3_600_000;

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
  await Promise.all([
    ActivityModel.init(),
    ScheduledSessionModel.init(),
    BookingModel.init(),
    WaitlistEntryModel.init(),
    UserModel.init(),
    TenantSettingsModel.init(),
  ]);
});

afterAll(async () => {
  await disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await clearBookingData();
  await TenantSettingsModel.deleteMany({});
});

async function makeMember(label: string): Promise<TestSession> {
  const userId = new Types.ObjectId().toString();
  const session = await createSession({
    userId,
    email: `${label}@tenant-a.test`,
    name: label,
    tenantId: TENANT_A,
    roles: ['member'],
  });
  await seedPass(TENANT_A, userId, { credits: 10 });
  return session;
}

async function setDailyLimit(limit: number | null): Promise<void> {
  await TenantSettingsModel.updateOne(
    { tenantId: TENANT_A },
    { $set: { memberDailyBookingLimit: limit } },
    { upsert: true },
  );
}

/** A fixed day three days out, at 15:00 UTC (12:00 in the default gym zone). */
function dayAt(hourUtc: number, dayOffset = 3): Date {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + dayOffset, hourUtc),
  );
}

describe('member daily booking limit', () => {
  it('blocks a second class on the same gym day once the limit is reached', async () => {
    const activityId = await seedActivity(TENANT_A);
    const member = await makeMember('limit-same-day');
    const first = await seedSession(TENANT_A, activityId, { startAt: dayAt(15), capacity: 5 });
    const second = await seedSession(TENANT_A, activityId, {
      startAt: new Date(dayAt(15).getTime() + 5 * HOUR),
      capacity: 5,
    });
    await setDailyLimit(1);

    const ok = await request(app).post(`/api/sessions/${first}/bookings`).set(writeHeaders(member));
    expect(ok.status).toBe(201);

    const blocked = await request(app)
      .post(`/api/sessions/${second}/bookings`)
      .set(writeHeaders(member));
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('DAILY_LIMIT_REACHED');
    expect(await BookingModel.countDocuments({ sessionId: second })).toBe(0);
  });

  it('does not count classes on another day', async () => {
    const activityId = await seedActivity(TENANT_A);
    const member = await makeMember('limit-other-day');
    const today = await seedSession(TENANT_A, activityId, { startAt: dayAt(15), capacity: 5 });
    const tomorrow = await seedSession(TENANT_A, activityId, {
      startAt: dayAt(15, 4),
      capacity: 5,
    });
    await setDailyLimit(1);

    await request(app).post(`/api/sessions/${today}/bookings`).set(writeHeaders(member));
    const response = await request(app)
      .post(`/api/sessions/${tomorrow}/bookings`)
      .set(writeHeaders(member));

    expect(response.status).toBe(201);
  });

  it('frees the day when a booking is cancelled', async () => {
    const activityId = await seedActivity(TENANT_A);
    const member = await makeMember('limit-cancel');
    const first = await seedSession(TENANT_A, activityId, { startAt: dayAt(15), capacity: 5 });
    const second = await seedSession(TENANT_A, activityId, {
      startAt: new Date(dayAt(15).getTime() + 5 * HOUR),
      capacity: 5,
    });
    await setDailyLimit(1);
    const booked = await request(app)
      .post(`/api/sessions/${first}/bookings`)
      .set(writeHeaders(member));
    await request(app).delete(`/api/bookings/${booked.body.booking.id}`).set(writeHeaders(member));

    const response = await request(app)
      .post(`/api/sessions/${second}/bookings`)
      .set(writeHeaders(member));

    expect(response.status).toBe(201);
  });

  it('treats null as no limit', async () => {
    const activityId = await seedActivity(TENANT_A);
    const member = await makeMember('limit-none');
    const first = await seedSession(TENANT_A, activityId, { startAt: dayAt(15), capacity: 5 });
    const second = await seedSession(TENANT_A, activityId, {
      startAt: new Date(dayAt(15).getTime() + 5 * HOUR),
      capacity: 5,
    });
    await setDailyLimit(null);

    await request(app).post(`/api/sessions/${first}/bookings`).set(writeHeaders(member));
    const response = await request(app)
      .post(`/api/sessions/${second}/bookings`)
      .set(writeHeaders(member));

    expect(response.status).toBe(201);
  });
});
