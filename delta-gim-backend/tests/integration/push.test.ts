import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendNotification as webpushSend } from 'web-push';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { ActivityModel } from '../../src/models/activity.js';
import { BookingModel } from '../../src/models/booking.js';
import { NotificationModel } from '../../src/models/notification.js';
import { PushSubscriptionModel } from '../../src/models/push-subscription.js';
import { ReminderLogModel } from '../../src/models/reminder-log.js';
import { ScheduledSessionModel } from '../../src/models/scheduled-session.js';
import { UserModel } from '../../src/models/user.js';
import type { CreateNotificationInput } from '../../src/modules/notifications/notifications.schemas.js';
import { createNotificationService } from '../../src/modules/notifications/notifications.service.js';
import { sendClassReminders } from '../../src/modules/push/class-reminders.js';
import { createPushSender, type PushSender } from '../../src/modules/push/push.service.js';
import { createSession, writeHeaders, type TestSession } from '../helpers/session.js';
import {
  clearBookingData,
  seedActivity,
  seedBooking,
  seedSession,
  TENANT_A,
  TENANT_B,
} from '../helpers/booking-fixtures.js';

vi.mock('web-push', () => ({
  setVapidDetails: vi.fn(),
  sendNotification: vi.fn(),
}));

const sendNotification = vi.mocked(webpushSend);
const VAPID = { publicKey: 'BPublicTest', privateKey: 'private-test', subject: 'mailto:ops@test' };
const app = buildApp({ apiBasePath: '/api' });

let mongo: MongoMemoryServer;
let member: TestSession;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
  await Promise.all([
    ActivityModel.init(),
    ScheduledSessionModel.init(),
    BookingModel.init(),
    UserModel.init(),
    NotificationModel.init(),
    PushSubscriptionModel.init(),
    ReminderLogModel.init(),
  ]);
  member = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f931',
    email: 'push-member@tenant-a.test',
    name: 'Push Member',
    tenantId: TENANT_A,
    roles: ['member'],
  });
});

afterAll(async () => {
  await disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  sendNotification.mockReset();
  sendNotification.mockResolvedValue({ statusCode: 201, body: '', headers: {} });
  await clearBookingData();
  await PushSubscriptionModel.deleteMany({});
  await ReminderLogModel.deleteMany({});
  await NotificationModel.deleteMany({});
});

function subscription(endpoint: string) {
  return { endpoint, keys: { p256dh: 'p256dh-key', auth: 'auth-key' } };
}

describe('push sender', () => {
  it('delivers only to the members of the same tenant', async () => {
    const userId = new Types.ObjectId();
    const otherUserId = new Types.ObjectId();
    await PushSubscriptionModel.create([
      { tenantId: TENANT_A, userId, ...subscription('https://push.test/a') },
      { tenantId: TENANT_B, userId, ...subscription('https://push.test/b') },
      { tenantId: TENANT_A, userId: otherUserId, ...subscription('https://push.test/c') },
    ]);

    const sender = createPushSender({ vapid: VAPID });
    await sender.sendToUsers(String(TENANT_A), [String(userId)], {
      title: 'Hola',
      body: 'Mensaje',
      url: '/',
    });

    expect(sendNotification).toHaveBeenCalledTimes(1);
    expect(sendNotification.mock.calls[0]?.[0]).toMatchObject({ endpoint: 'https://push.test/a' });
  });

  it('removes an endpoint the push service reports as gone', async () => {
    const userId = new Types.ObjectId();
    await PushSubscriptionModel.create({
      tenantId: TENANT_A,
      userId,
      ...subscription('https://push.test/gone'),
    });
    sendNotification.mockRejectedValueOnce(Object.assign(new Error('gone'), { statusCode: 410 }));

    await createPushSender({ vapid: VAPID }).sendToUsers(String(TENANT_A), [String(userId)], {
      title: 't',
      body: 'b',
      url: '/',
    });

    expect(await PushSubscriptionModel.countDocuments({ userId })).toBe(0);
  });

  it('keeps the endpoint and does not throw on a transient failure', async () => {
    const userId = new Types.ObjectId();
    await PushSubscriptionModel.create({
      tenantId: TENANT_A,
      userId,
      ...subscription('https://push.test/flaky'),
    });
    sendNotification.mockRejectedValueOnce(Object.assign(new Error('boom'), { statusCode: 500 }));

    await expect(
      createPushSender({ vapid: VAPID }).sendToUsers(String(TENANT_A), [String(userId)], {
        title: 't',
        body: 'b',
        url: '/',
      }),
    ).resolves.toBeUndefined();
    expect(await PushSubscriptionModel.countDocuments({ userId })).toBe(1);
  });

  it('is a no-op without VAPID keys', async () => {
    const userId = new Types.ObjectId();
    await PushSubscriptionModel.create({
      tenantId: TENANT_A,
      userId,
      ...subscription('https://push.test/off'),
    });

    const sender = createPushSender({ vapid: null });
    await sender.sendToUsers(String(TENANT_A), [String(userId)], {
      title: 't',
      body: 'b',
      url: '/',
    });

    expect(sender.publicKey).toBeNull();
    expect(sendNotification).not.toHaveBeenCalled();
  });
});

describe('notifications push fan-out', () => {
  it('pushes every stored notification to its recipient', async () => {
    const calls: Array<[string, string[]]> = [];
    const push: PushSender = {
      publicKey: null,
      sendToUsers: async (tenantId, userIds) => {
        calls.push([tenantId, [...userIds]]);
      },
    };
    const userId = String(new Types.ObjectId());

    await createNotificationService({ push }).create({
      tenantId: String(TENANT_A),
      userId,
      type: 'waitlist_promoted',
      title: 'Lugar disponible',
      body: 'Ya estás inscripto',
    });

    expect(calls).toEqual([[String(TENANT_A), [userId]]]);
  });
});

describe('GET /api/push/config and subscriptions', () => {
  it('reports a null public key when VAPID is not configured', async () => {
    const response = await request(app).get('/api/push/config').set(writeHeaders(member));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ publicKey: null });
  });

  it('refuses to subscribe while push is disabled', async () => {
    const response = await request(app)
      .post('/api/push/subscriptions')
      .set(writeHeaders(member))
      .send(subscription('https://push.test/member'));

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('PUSH_DISABLED');
  });

  it('rejects a malformed endpoint', async () => {
    const response = await request(app)
      .post('/api/push/subscriptions')
      .set(writeHeaders(member))
      .send({ endpoint: 'not-a-url', keys: { p256dh: 'a', auth: 'b' } });

    expect(response.status).toBe(400);
  });
});

describe('class reminders', () => {
  it('reminds each booked member once, inside the lead window only', async () => {
    const now = new Date();
    const activityId = await seedActivity(TENANT_A);
    const soon = await seedSession(TENANT_A, activityId, {
      startAt: new Date(now.getTime() + 30 * 60 * 1000),
      capacity: 5,
      bookedCount: 1,
    });
    const later = await seedSession(TENANT_A, activityId, {
      startAt: new Date(now.getTime() + 3 * 60 * 60 * 1000),
      capacity: 5,
      bookedCount: 1,
    });
    const userId = new Types.ObjectId();
    await seedBooking(TENANT_A, soon, String(userId));
    await seedBooking(TENANT_A, later, String(new Types.ObjectId()));

    const notify = vi.fn<(inputs: readonly CreateNotificationInput[]) => Promise<void>>(
      async () => undefined,
    );
    const first = await sendClassReminders({ notify, now: () => now });
    const second = await sendClassReminders({ notify, now: () => now });

    expect(first).toBe(1);
    expect(second).toBe(0);
    expect(notify).toHaveBeenCalledTimes(1);
    const [inputs] = notify.mock.calls[0] ?? [[]];
    expect(inputs[0]).toMatchObject({ userId: String(userId), type: 'session_reminder' });
    expect(await ScheduledSessionModel.countDocuments({ _id: soon })).toBe(1);
  });
});
