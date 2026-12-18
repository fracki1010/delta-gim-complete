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

async function makeMember(label: string): Promise<{ session: TestSession; passId: string }> {
  const userId = new Types.ObjectId().toString();
  const session = await createSession({
    userId,
    email: `${label}@tenant-a.test`,
    name: label,
    tenantId: TENANT_A,
    roles: ['member'],
  });
  const passId = await seedPass(TENANT_A, userId, { credits: 10 });
  return { session, passId };
}

async function setSettings(fields: Record<string, unknown>): Promise<void> {
  await TenantSettingsModel.updateOne({ tenantId: TENANT_A }, { $set: fields }, { upsert: true });
}

async function remainingCredits(passId: string): Promise<number> {
  const pass = await PassModel.findById(passId).lean();
  return pass?.remaining ?? -1;
}

describe('member late cancel', () => {
  it('refunds the credit when the member cancels before the cutoff', async () => {
    const activityId = await seedActivity(TENANT_A);
    const { session: member, passId } = await makeMember('cancel-early');
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: new Date(Date.now() + 5 * 60 * MINUTE),
      capacity: 5,
    });
    const booked = await request(app)
      .post(`/api/sessions/${sessionId}/bookings`)
      .set(writeHeaders(member));
    expect(booked.status).toBe(201);
    expect(await remainingCredits(passId)).toBe(9);
    await setSettings({ memberCancelCutoffMinutes: 120 });

    const response = await request(app)
      .delete(`/api/bookings/${booked.body.booking.id}`)
      .set(writeHeaders(member));

    expect(response.status).toBe(204);
    expect(await BookingModel.countDocuments({ sessionId, status: 'cancelled' })).toBe(1);
    expect(await remainingCredits(passId)).toBe(10);
  });

  it('frees the seat but forfeits the credit when the member cancels after the cutoff', async () => {
    const activityId = await seedActivity(TENANT_A);
    const { session: member, passId } = await makeMember('cancel-late');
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

    expect(response.status).toBe(204);
    expect(await BookingModel.countDocuments({ sessionId, status: 'cancelled' })).toBe(1);
    expect(await BookingModel.countDocuments({ sessionId, status: 'booked' })).toBe(0);
    expect(await remainingCredits(passId)).toBe(9);
  });

  it('treats null as no cutoff, so every member cancel before the start refunds', async () => {
    const activityId = await seedActivity(TENANT_A);
    const { session: member, passId } = await makeMember('cancel-unlimited');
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
    expect(await remainingCredits(passId)).toBe(10);
  });
});
