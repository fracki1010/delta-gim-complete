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

async function setSettings(fields: Record<string, unknown>): Promise<void> {
  await TenantSettingsModel.updateOne({ tenantId: TENANT_A }, { $set: fields }, { upsert: true });
}

describe('member cancel cutoff', () => {
  it('blocks a member cancel inside the configured window', async () => {
    const activityId = await seedActivity(TENANT_A);
    const member = await makeMember('cancel-closed');
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: new Date(Date.now() + 90 * MINUTE),
      capacity: 5,
    });
    const booked = await request(app)
      .post(`/api/sessions/${sessionId}/bookings`)
      .set(writeHeaders(member));
    expect(booked.status).toBe(201);
    await setSettings({ memberCancelCutoffMinutes: 120 });

    const response = await request(app)
      .delete(`/api/bookings/${booked.body.booking.id}`)
      .set(writeHeaders(member));

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('CANCEL_CLOSED');
    expect(await BookingModel.countDocuments({ sessionId, status: 'booked' })).toBe(1);
  });

  it('lets a member cancel before the window closes', async () => {
    const activityId = await seedActivity(TENANT_A);
    const member = await makeMember('cancel-open');
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: new Date(Date.now() + 90 * MINUTE),
      capacity: 5,
    });
    const booked = await request(app)
      .post(`/api/sessions/${sessionId}/bookings`)
      .set(writeHeaders(member));
    await setSettings({ memberCancelCutoffMinutes: 30 });

    const response = await request(app)
      .delete(`/api/bookings/${booked.body.booking.id}`)
      .set(writeHeaders(member));

    expect(response.status).toBe(204);
    expect(await BookingModel.countDocuments({ sessionId, status: 'cancelled' })).toBe(1);
  });

  it('treats null as no limit, so members can cancel until the class starts', async () => {
    const activityId = await seedActivity(TENANT_A);
    const member = await makeMember('cancel-unlimited');
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: new Date(Date.now() + 90 * MINUTE),
      capacity: 5,
    });
    const booked = await request(app)
      .post(`/api/sessions/${sessionId}/bookings`)
      .set(writeHeaders(member));
    await setSettings({ memberCancelCutoffMinutes: null });

    const response = await request(app)
      .delete(`/api/bookings/${booked.body.booking.id}`)
      .set(writeHeaders(member));

    expect(response.status).toBe(204);
  });
});
