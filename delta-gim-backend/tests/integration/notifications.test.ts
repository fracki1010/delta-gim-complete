import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { ActivityModel } from '../../src/models/activity.js';
import { BookingModel } from '../../src/models/booking.js';
import { NotificationModel, type NotificationType } from '../../src/models/notification.js';
import { PassModel } from '../../src/models/pass.js';
import { ScheduledSessionModel } from '../../src/models/scheduled-session.js';
import { UserModel } from '../../src/models/user.js';
import { WaitlistEntryModel } from '../../src/models/waitlist-entry.js';
import { createSession, readHeaders, writeHeaders, type TestSession } from '../helpers/session.js';
import {
  clearBookingData,
  futureDate,
  pastDate,
  seedActivity,
  seedBooking,
  seedPass,
  seedSession,
  seedUser,
  seedWaitlistEntry,
  TENANT_A,
  TENANT_B,
} from '../helpers/booking-fixtures.js';

const app = buildApp({ apiBasePath: '/api' });

let mongo: MongoMemoryServer;
let memberA1: TestSession;
let memberA2: TestSession;
let receptionA: TestSession;
let adminA: TestSession;
let memberB: TestSession;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
  await Promise.all([
    ActivityModel.init(),
    ScheduledSessionModel.init(),
    BookingModel.init(),
    WaitlistEntryModel.init(),
    UserModel.init(),
    PassModel.init(),
    NotificationModel.init(),
  ]);

  memberA1 = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f911',
    email: 'member1@tenant-a.test',
    name: 'Member One',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  memberA2 = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f912',
    email: 'member2@tenant-a.test',
    name: 'Member Two',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  receptionA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f913',
    email: 'reception@tenant-a.test',
    name: 'Reception A',
    tenantId: TENANT_A,
    roles: ['reception'],
  });
  adminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f914',
    email: 'admin@tenant-a.test',
    name: 'Admin A',
    tenantId: TENANT_A,
    roles: ['admin'],
  });
  memberB = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f921',
    email: 'member@tenant-b.test',
    name: 'Member B',
    tenantId: TENANT_B,
    roles: ['member'],
  });
});

afterAll(async () => {
  await disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await clearBookingData();
});

interface SeedNotificationOptions {
  type?: NotificationType;
  title?: string;
  body?: string;
  readAt?: Date | null;
  data?: Record<string, unknown>;
}

async function seedNotification(
  tenantId: string,
  userId: string,
  options: SeedNotificationOptions = {},
): Promise<string> {
  const notification = await NotificationModel.create({
    tenantId: new Types.ObjectId(tenantId),
    userId: new Types.ObjectId(userId),
    type: options.type ?? 'pass_granted',
    title: options.title ?? 'Notificación',
    body: options.body ?? 'Cuerpo',
    ...(options.readAt !== undefined ? { readAt: options.readAt } : {}),
    ...(options.data !== undefined ? { data: options.data } : {}),
  });
  return String(notification._id);
}

describe('GET /api/notifications/me', () => {
  it('returns the member inbox newest first with an unread count', async () => {
    const older = await seedNotification(TENANT_A, memberA1.actor.userId, {
      title: 'Antigua',
      readAt: pastDate(),
    });
    const middle = await seedNotification(TENANT_A, memberA1.actor.userId, { title: 'Media' });
    const newest = await seedNotification(TENANT_A, memberA1.actor.userId, { title: 'Nueva' });
    await seedNotification(TENANT_A, memberA2.actor.userId, { title: 'Ajena' });
    await seedNotification(TENANT_B, memberB.actor.userId, { title: 'Otro gimnasio' });

    const response = await request(app).get('/api/notifications/me').set(readHeaders(memberA1));

    expect(response.status).toBe(200);
    expect(response.body.unreadCount).toBe(2);
    expect(response.body.notifications.map((item: { id: string }) => item.id)).toEqual([
      newest,
      middle,
      older,
    ]);
    expect(response.body.notifications[2]).toMatchObject({ readAt: expect.any(String) });
  });

  it('filters unread only while keeping the total unread count', async () => {
    await seedNotification(TENANT_A, memberA1.actor.userId, { readAt: pastDate() });
    await seedNotification(TENANT_A, memberA1.actor.userId);
    await seedNotification(TENANT_A, memberA1.actor.userId);

    const response = await request(app)
      .get('/api/notifications/me?unreadOnly=true&limit=1')
      .set(readHeaders(memberA1));

    expect(response.status).toBe(200);
    expect(response.body.unreadCount).toBe(2);
    expect(response.body.notifications).toHaveLength(1);
    expect(response.body.notifications[0].readAt).toBeNull();
  });

  it('requires authentication and a tenant', async () => {
    const anonymous = await request(app).get('/api/notifications/me');
    expect(anonymous.status).toBe(401);
  });
});

describe('PATCH /api/notifications/:id/read', () => {
  it('marks one own notification read and is idempotent', async () => {
    const id = await seedNotification(TENANT_A, memberA1.actor.userId);

    const first = await request(app)
      .patch(`/api/notifications/${id}/read`)
      .set(writeHeaders(memberA1));
    const second = await request(app)
      .patch(`/api/notifications/${id}/read`)
      .set(writeHeaders(memberA1));

    expect(first.status).toBe(204);
    expect(second.status).toBe(204);
    expect((await NotificationModel.findById(id).lean())?.readAt).toBeInstanceOf(Date);
  });

  it('does not let a member read another member notification', async () => {
    const otherId = await seedNotification(TENANT_A, memberA2.actor.userId);

    const response = await request(app)
      .patch(`/api/notifications/${otherId}/read`)
      .set(writeHeaders(memberA1));

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOTIFICATION_NOT_FOUND');
    expect((await NotificationModel.findById(otherId).lean())?.readAt).toBeNull();
  });

  it('does not enumerate another tenant notification', async () => {
    const foreignId = await seedNotification(TENANT_B, memberB.actor.userId);

    const response = await request(app)
      .patch(`/api/notifications/${foreignId}/read`)
      .set(writeHeaders(memberA1));

    expect(response.status).toBe(404);
  });
});

describe('PATCH /api/notifications/read-all', () => {
  it('marks every own unread notification read and leaves others untouched', async () => {
    await seedNotification(TENANT_A, memberA1.actor.userId);
    await seedNotification(TENANT_A, memberA1.actor.userId);
    const otherId = await seedNotification(TENANT_A, memberA2.actor.userId);

    const response = await request(app)
      .patch('/api/notifications/read-all')
      .set(writeHeaders(memberA1));

    expect(response.status).toBe(204);
    const mine = await NotificationModel.find({
      tenantId: new Types.ObjectId(TENANT_A),
      userId: new Types.ObjectId(memberA1.actor.userId),
    }).lean();
    expect(mine.every((notification) => notification.readAt instanceof Date)).toBe(true);
    expect((await NotificationModel.findById(otherId).lean())?.readAt).toBeNull();
  });
});

describe('notification producers', () => {
  it('notifies a promoted waiter with activity, session, and start time', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: futureDate(),
      capacity: 1,
      bookedCount: 1,
    });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);
    await seedWaitlistEntry(TENANT_A, sessionId, memberA2.actor.userId);
    await seedPass(TENANT_A, memberA2.actor.userId, { credits: 1 });

    const response = await request(app)
      .delete(`/api/bookings/${bookingId}`)
      .set(writeHeaders(memberA1));

    expect(response.status).toBe(204);

    const notification = await NotificationModel.findOne({
      tenantId: new Types.ObjectId(TENANT_A),
      userId: new Types.ObjectId(memberA2.actor.userId),
    }).lean();

    expect(notification).not.toBeNull();
    expect(notification?.type).toBe('waitlist_promoted');
    expect(notification?.body).toContain('CrossFit');
    expect(notification?.body).toContain('Te promovimos');
    expect(notification?.data).toMatchObject({
      sessionId,
      activityId,
      activityName: 'CrossFit',
    });
    expect(notification?.data?.startAt).toEqual(expect.any(String));
  });

  it('notifies every booked member when a session is cancelled', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      startAt: futureDate(),
      capacity: 2,
      bookedCount: 2,
    });
    const bookingOne = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);
    await seedBooking(TENANT_A, sessionId, memberA2.actor.userId);
    const passId = await seedPass(TENANT_A, memberA1.actor.userId, { credits: 2 });
    await PassModel.updateOne({ _id: passId }, { $set: { remaining: 1 } });
    await BookingModel.updateOne({ _id: bookingOne }, { $set: { passId } });

    const response = await request(app)
      .delete(`/api/sessions/${sessionId}`)
      .set(writeHeaders(adminA));

    expect(response.status).toBe(204);

    const rows = await NotificationModel.find({
      tenantId: new Types.ObjectId(TENANT_A),
      type: 'session_cancelled',
    }).lean();
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => String(row.userId)).sort()).toEqual(
      [memberA1.actor.userId, memberA2.actor.userId].sort(),
    );
    for (const row of rows) {
      expect(row.title).toBe('Clase cancelada');
      expect(row.body).toContain('CrossFit');
      expect(row.body).toContain('cancelada');
      expect(row.data).toMatchObject({ sessionId, activityName: 'CrossFit' });
    }

    const refunded = rows.find((row) => String(row.userId) === memberA1.actor.userId);
    expect(refunded?.body).toContain('Te devolvimos 1 crédito');
    expect(refunded?.data).toMatchObject({ refunded: true });
    expect((await PassModel.findById(passId).lean())?.remaining).toBe(2);
  });

  it('notifies a member when reception grants a pass', async () => {
    await seedUser(memberA1.actor.userId, {
      tenantId: TENANT_A,
      name: 'Member One',
      email: 'member1@tenant-a.test',
    });

    const response = await request(app)
      .post('/api/passes')
      .set(writeHeaders(receptionA))
      .send({
        userId: memberA1.actor.userId,
        credits: 3,
        expiresAt: futureDate(30).toISOString(),
        type: 'pack',
      });

    expect(response.status).toBe(201);

    const notification = await NotificationModel.findOne({
      userId: new Types.ObjectId(memberA1.actor.userId),
    }).lean();

    expect(notification).not.toBeNull();
    expect(notification?.type).toBe('pass_granted');
    expect(notification?.body).toContain('3 créditos');
    expect(notification?.data).toMatchObject({ credits: 3 });
  });

  it('keeps a pass grant successful when the notification write fails', async () => {
    await seedUser(memberA1.actor.userId, {
      tenantId: TENANT_A,
      name: 'Member One',
      email: 'member1@tenant-a.test',
    });
    const createSpy = vi
      .spyOn(NotificationModel, 'create')
      .mockRejectedValueOnce(new Error('notification transport down'));

    try {
      const response = await request(app)
        .post('/api/passes')
        .set(writeHeaders(receptionA))
        .send({
          userId: memberA1.actor.userId,
          credits: 2,
          expiresAt: futureDate(30).toISOString(),
        });

      expect(response.status).toBe(201);
    } finally {
      createSpy.mockRestore();
    }

    expect(await PassModel.countDocuments({ userId: memberA1.actor.userId })).toBe(1);
    expect(await NotificationModel.countDocuments({})).toBe(0);
  });

  it('keeps the cancellation cascade intact when notifications fail', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, {
      capacity: 1,
      bookedCount: 1,
    });
    const bookingId = await seedBooking(TENANT_A, sessionId, memberA1.actor.userId);
    const insertSpy = vi
      .spyOn(NotificationModel, 'insertMany')
      .mockRejectedValueOnce(new Error('notification transport down'));

    try {
      const response = await request(app)
        .delete(`/api/sessions/${sessionId}`)
        .set(writeHeaders(adminA));

      expect(response.status).toBe(204);
    } finally {
      insertSpy.mockRestore();
    }

    expect((await BookingModel.findById(bookingId).lean())?.status).toBe('cancelled');
    expect(await NotificationModel.countDocuments({})).toBe(0);
  });
});
