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
  futureDate,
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
});

async function makeMember(
  label: string,
  credits: number,
): Promise<{ session: TestSession; passId: string; userId: string }> {
  const userId = new Types.ObjectId().toString();
  const session = await createSession({
    userId,
    email: `${label}@tenant-a.test`,
    name: label,
    tenantId: TENANT_A,
    roles: ['member'],
  });
  const passId = await seedPass(TENANT_A, userId, { credits });
  return { session, passId, userId };
}

async function makeStaff(role: 'admin' | 'reception'): Promise<TestSession> {
  return createSession({
    userId: new Types.ObjectId().toString(),
    email: `${role}@tenant-a.test`,
    name: role,
    tenantId: TENANT_A,
    roles: [role],
  });
}

async function remainingCredits(passId: string): Promise<number> {
  const pass = await PassModel.findById(passId).lean();
  return pass?.remaining ?? -1;
}

/** Book a member, then cancel the class the way staff does (cascade included). */
async function bookAndCancel(
  member: TestSession,
  admin: TestSession,
  sessionId: string,
): Promise<void> {
  const booked = await request(app)
    .post(`/api/sessions/${sessionId}/bookings`)
    .set(writeHeaders(member));
  expect(booked.status).toBe(201);

  const cancelled = await request(app)
    .delete(`/api/sessions/${sessionId}`)
    .set(writeHeaders(admin))
    .send({ reason: 'Feriado' });
  expect(cancelled.status).toBe(204);
}

describe('admin cancelled-session recovery', () => {
  it('lists only upcoming cancelled classes with their removed bookings', async () => {
    const admin = await makeStaff('admin');
    const activityId = await seedActivity(TENANT_A);
    await ActivityModel.updateOne({ _id: activityId }, { $set: { name: 'Pilates' } });
    const { session: member } = await makeMember('list-member', 10);
    const upcoming = await seedSession(TENANT_A, activityId, {
      startAt: futureDate(3),
      capacity: 5,
    });
    const past = await seedSession(TENANT_A, activityId, {
      startAt: new Date(Date.now() - 2 * HOUR),
      capacity: 5,
    });
    await bookAndCancel(member, admin, upcoming);

    await ScheduledSessionModel.updateOne(
      { _id: past },
      { $set: { status: 'cancelled', cancelledAt: new Date() } },
    );

    const response = await request(app)
      .get('/api/bookings/cancelled-sessions')
      .set(writeHeaders(admin));
    expect(response.status).toBe(200);
    expect(response.body.sessions).toHaveLength(1);
    expect(response.body.sessions[0]).toMatchObject({
      id: upcoming,
      activityName: 'Pilates',
      restorableBookings: 1,
    });
  });

  it('reopens the class and charges the member again', async () => {
    const admin = await makeStaff('admin');
    const activityId = await seedActivity(TENANT_A);
    const { session: member, passId, userId } = await makeMember('restore-ok', 10);
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: futureDate(3),
      capacity: 5,
    });
    await bookAndCancel(member, admin, sessionId);
    expect(await remainingCredits(passId)).toBe(10);

    const response = await request(app)
      .post(`/api/sessions/${sessionId}/restore`)
      .set(writeHeaders(admin));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ sessionId, restored: 1, failed: [] });
    expect(await remainingCredits(passId)).toBe(9);

    const session = await ScheduledSessionModel.findById(sessionId).lean();
    expect(session?.status).toBe('scheduled');
    expect(session?.bookedCount).toBe(1);

    const booking = await BookingModel.findOne({ sessionId, userId }).lean();
    expect(booking?.status).toBe('booked');
  });

  it('leaves a member without credits cancelled and reports why', async () => {
    const admin = await makeStaff('admin');
    const activityId = await seedActivity(TENANT_A);
    const { session: member, passId, userId } = await makeMember('restore-broke', 10);
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: futureDate(3),
      capacity: 5,
    });
    await bookAndCancel(member, admin, sessionId);
    await PassModel.updateOne({ _id: passId }, { $set: { remaining: 0 } });

    const response = await request(app)
      .post(`/api/sessions/${sessionId}/restore`)
      .set(writeHeaders(admin));

    expect(response.status).toBe(200);
    expect(response.body.restored).toBe(0);
    expect(response.body.failed).toHaveLength(1);
    expect(response.body.failed[0].code).toBeTruthy();

    const session = await ScheduledSessionModel.findById(sessionId).lean();
    expect(session?.status).toBe('scheduled');
    const booking = await BookingModel.findOne({ sessionId, userId }).lean();
    expect(booking?.status).toBe('cancelled');
    expect(await remainingCredits(passId)).toBe(0);
  });

  it('rejects restoring a class that is not cancelled', async () => {
    const admin = await makeStaff('admin');
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: futureDate(3),
      capacity: 5,
    });

    const response = await request(app)
      .post(`/api/sessions/${sessionId}/restore`)
      .set(writeHeaders(admin));

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('SESSION_NOT_CANCELLED');
  });

  it('is admin only', async () => {
    const reception = await makeStaff('reception');
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: futureDate(3),
      capacity: 5,
    });

    const response = await request(app)
      .post(`/api/sessions/${sessionId}/restore`)
      .set(writeHeaders(reception));

    expect(response.status).toBe(403);
  });
});
