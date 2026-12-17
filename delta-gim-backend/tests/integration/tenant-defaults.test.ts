import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { ActivityModel } from '../../src/models/activity.js';
import { BookingModel } from '../../src/models/booking.js';
import { InvitationModel } from '../../src/models/invitation.js';
import { NotificationModel } from '../../src/models/notification.js';
import { ReminderLogModel } from '../../src/models/reminder-log.js';
import { ScheduledSessionModel } from '../../src/models/scheduled-session.js';
import { TenantSettingsModel } from '../../src/models/tenant-settings.js';
import { UserModel } from '../../src/models/user.js';
import { sendClassReminders } from '../../src/modules/push/class-reminders.js';
import { createSession, writeHeaders, type TestSession } from '../helpers/session.js';
import {
  clearBookingData,
  seedActivity,
  seedBooking,
  seedSession,
  TENANT_A,
} from '../helpers/booking-fixtures.js';

vi.mock('web-push', () => ({ setVapidDetails: vi.fn(), sendNotification: vi.fn() }));

const app = buildApp({ apiBasePath: '/api' });
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

let mongo: MongoMemoryServer;
let admin: TestSession;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
  await Promise.all([
    ActivityModel.init(),
    ScheduledSessionModel.init(),
    BookingModel.init(),
    UserModel.init(),
    InvitationModel.init(),
    NotificationModel.init(),
    ReminderLogModel.init(),
    TenantSettingsModel.init(),
  ]);
  admin = await createSession({
    userId: new Types.ObjectId().toString(),
    email: 'defaults-admin@tenant-a.test',
    name: 'Defaults Admin',
    tenantId: TENANT_A,
    roles: ['admin'],
  });
});

afterAll(async () => {
  await disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await clearBookingData();
  await TenantSettingsModel.deleteMany({});
  await InvitationModel.deleteMany({});
  await ReminderLogModel.deleteMany({});
  await NotificationModel.deleteMany({});
});

describe('invitation expiry default', () => {
  it('uses the gym default when the admin does not choose a validity', async () => {
    await TenantSettingsModel.create({ tenantId: TENANT_A, invitationExpiryDays: 14 });

    const before = Date.now();
    const response = await request(app)
      .post('/api/invitations')
      .set(writeHeaders(admin))
      .send({ email: 'newbie@tenant-a.test', role: 'member' });

    expect(response.status).toBe(201);
    const expiresAt = new Date(response.body.invitation.expiresAt).getTime();
    expect(expiresAt - before).toBeGreaterThanOrEqual(14 * DAY - MINUTE);
    expect(expiresAt - before).toBeLessThanOrEqual(14 * DAY + MINUTE);
  });

  it('keeps an explicit request value over the gym default', async () => {
    await TenantSettingsModel.create({ tenantId: TENANT_A, invitationExpiryDays: 14 });

    const before = Date.now();
    const response = await request(app)
      .post('/api/invitations')
      .set(writeHeaders(admin))
      .send({ email: 'explicit@tenant-a.test', role: 'member', expiresInDays: 2 });

    const expiresAt = new Date(response.body.invitation.expiresAt).getTime();
    expect(expiresAt - before).toBeLessThanOrEqual(2 * DAY + MINUTE);
  });
});

describe('reminder lead per gym', () => {
  it('reminds only inside the gym lead window', async () => {
    await TenantSettingsModel.create({ tenantId: TENANT_A, reminderLeadMinutes: 15 });
    const now = new Date();
    const activityId = await seedActivity(TENANT_A);
    const inside = await seedSession(TENANT_A, activityId, {
      startAt: new Date(now.getTime() + 10 * MINUTE),
      capacity: 5,
      bookedCount: 1,
    });
    const outside = await seedSession(TENANT_A, activityId, {
      startAt: new Date(now.getTime() + 30 * MINUTE),
      capacity: 5,
      bookedCount: 1,
    });
    await seedBooking(TENANT_A, inside, String(new Types.ObjectId()));
    await seedBooking(TENANT_A, outside, String(new Types.ObjectId()));

    const notify = vi.fn(async () => undefined);
    const sent = await sendClassReminders({ notify, now: () => now });

    expect(sent).toBe(1);
  });
});
