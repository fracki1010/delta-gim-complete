import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { createEventBus, type LiveTopic } from '../../src/live/event-bus.js';
import { ActivityModel } from '../../src/models/activity.js';
import { BookingModel } from '../../src/models/booking.js';
import { NotificationModel } from '../../src/models/notification.js';
import { PassModel } from '../../src/models/pass.js';
import { ScheduledSessionModel } from '../../src/models/scheduled-session.js';
import { SessionPoolModel } from '../../src/models/session-pool.js';
import { UserModel } from '../../src/models/user.js';
import { WaitlistEntryModel } from '../../src/models/waitlist-entry.js';
import { createSession, writeHeaders, type TestSession } from '../helpers/session.js';
import {
  clearBookingData,
  futureDate,
  seedActivity,
  seedBooking,
  seedPass,
  seedSession,
  seedUser,
  TENANT_A,
} from '../helpers/booking-fixtures.js';

const bus = createEventBus();
const app = buildApp({ apiBasePath: '/api', eventBus: bus });
const published: LiveTopic[][] = [];

let mongo: MongoMemoryServer;
let memberA1: TestSession;
let memberA2: TestSession;
let receptionA: TestSession;
let adminA: TestSession;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
  await Promise.all([
    ActivityModel.init(),
    ScheduledSessionModel.init(),
    SessionPoolModel.init(),
    BookingModel.init(),
    WaitlistEntryModel.init(),
    UserModel.init(),
    PassModel.init(),
    NotificationModel.init(),
  ]);

  memberA1 = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f811',
    email: 'member1@live-publish.test',
    name: 'Member One',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  memberA2 = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f812',
    email: 'member2@live-publish.test',
    name: 'Member Two',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  receptionA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f813',
    email: 'reception@live-publish.test',
    name: 'Reception A',
    tenantId: TENANT_A,
    roles: ['reception'],
  });
  adminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f814',
    email: 'admin@live-publish.test',
    name: 'Admin A',
    tenantId: TENANT_A,
    roles: ['admin'],
  });

  bus.subscribe(TENANT_A, (topics) => published.push([...topics]));
});

afterAll(async () => {
  await disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  published.length = 0;
  await clearBookingData();
});

describe('mutation publishing', () => {
  it('publishes agenda and bookings after a successful booking', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 2 });
    await seedPass(TENANT_A, memberA1.actor.userId, { credits: 10 });

    const response = await request(app)
      .post(`/api/sessions/${sessionId}/bookings`)
      .set(writeHeaders(memberA1));

    expect(response.status).toBe(201);
    expect(published).toContainEqual(['agenda', 'bookings']);
  });

  it('publishes the itinerary, bookings, and notifications after a cancellation', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 2 });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);

    const response = await request(app)
      .delete(`/api/bookings/${bookingId}`)
      .set(writeHeaders(memberA1));

    expect(response.status).toBe(204);
    expect(published).toContainEqual(['agenda', 'bookings', 'notifications']);
  });

  it('publishes the waitlist topics when a member joins', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      capacity: 1,
      bookedCount: 1,
    });
    await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);

    const response = await request(app)
      .post(`/api/sessions/${sessionId}/waitlist`)
      .set(writeHeaders(memberA2));

    expect(response.status).toBe(201);
    expect(published).toContainEqual(['agenda', 'bookings', 'waitlist']);
  });

  it('publishes agenda and sessions after a session is created', async () => {
    const activityId = await seedActivity(TENANT_A);

    const response = await request(app).post('/api/sessions').set(writeHeaders(adminA)).send({
      activityId,
      startAt: futureDate().toISOString(),
      timezone: 'America/New_York',
      capacity: 8,
    });

    expect(response.status).toBe(201);
    expect(published).toContainEqual(['agenda', 'sessions']);
  });

  it('publishes the cancellation cascade topics when a session is cancelled', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId);

    const response = await request(app)
      .delete(`/api/sessions/${sessionId}`)
      .set(writeHeaders(adminA));

    expect(response.status).toBe(204);
    expect(published).toContainEqual(['agenda', 'sessions', 'notifications']);
  });

  it('publishes passes and notifications after a grant', async () => {
    await seedUser(memberA1.actor.userId, {
      tenantId: TENANT_A,
      name: 'Member One',
      email: 'member1@live-publish.test',
    });

    const response = await request(app)
      .post('/api/passes')
      .set(writeHeaders(receptionA))
      .send({
        userId: memberA1.actor.userId,
        credits: 3,
        expiresAt: futureDate(30).toISOString(),
      });

    expect(response.status).toBe(201);
    expect(published).toContainEqual(['passes', 'notifications']);
  });

  it('does not publish when the mutation fails', async () => {
    const response = await request(app).post('/api/sessions').set(writeHeaders(adminA)).send({
      activityId: '64b7f0c2f1a2b3c4d5e6f999',
      startAt: futureDate().toISOString(),
      timezone: 'America/New_York',
    });

    expect(response.status).toBe(404);
    expect(published).toEqual([]);
  });
});
