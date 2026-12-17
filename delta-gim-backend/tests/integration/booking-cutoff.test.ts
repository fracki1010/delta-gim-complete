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
const MINUTE = 60_000;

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

async function setCutoff(minutes: number): Promise<void> {
  await TenantSettingsModel.updateOne(
    { tenantId: TENANT_A },
    { $set: { bookingCutoffMinutes: minutes } },
    { upsert: true },
  );
}

describe('configurable booking cutoff', () => {
  it('closes self-booking the configured minutes before the class', async () => {
    await setCutoff(30);
    const activityId = await seedActivity(TENANT_A);
    const member = await makeMember('cutoff-closed');
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: new Date(Date.now() + 20 * MINUTE),
      capacity: 5,
    });

    const response = await request(app)
      .post(`/api/sessions/${sessionId}/bookings`)
      .set(writeHeaders(member));

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('BOOKING_CLOSED');
    expect(await BookingModel.countDocuments({ sessionId })).toBe(0);
  });

  it('still accepts a booking before the cutoff', async () => {
    await setCutoff(30);
    const activityId = await seedActivity(TENANT_A);
    const member = await makeMember('cutoff-open');
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: new Date(Date.now() + 90 * MINUTE),
      capacity: 5,
    });

    const response = await request(app)
      .post(`/api/sessions/${sessionId}/bookings`)
      .set(writeHeaders(member));

    expect(response.status).toBe(201);
  });

  it('defaults to 60 minutes when the tenant never configured it', async () => {
    const activityId = await seedActivity(TENANT_A);
    const member = await makeMember('cutoff-default');
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: new Date(Date.now() + 45 * MINUTE),
      capacity: 5,
    });

    const response = await request(app)
      .post(`/api/sessions/${sessionId}/bookings`)
      .set(writeHeaders(member));

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('BOOKING_CLOSED');
  });

  it('closes waitlist joins under the same cutoff', async () => {
    await setCutoff(30);
    const activityId = await seedActivity(TENANT_A);
    const member = await makeMember('cutoff-waitlist');
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: new Date(Date.now() + 10 * MINUTE),
      capacity: 1,
      bookedCount: 1,
    });

    const response = await request(app)
      .post(`/api/sessions/${sessionId}/waitlist`)
      .set(writeHeaders(member));

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('BOOKING_CLOSED');
  });
});
