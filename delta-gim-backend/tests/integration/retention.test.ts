import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { connect, disconnect } from '../../src/lib/db.js';
import { NotificationModel } from '../../src/models/notification.js';
import { WaitlistEntryModel } from '../../src/models/waitlist-entry.js';
import {
  notificationRetentionCutoff,
  purgeReadNotifications,
} from '../../src/modules/notifications/notifications-retention.js';
import {
  purgeTerminalWaitlistEntries,
  waitlistRetentionCutoff,
} from '../../src/modules/waitlist/waitlist-retention.js';

const TENANT_A = '64b7f0c2f1a2b3c4d5e6f701';
const DAY_MS = 86_400_000;

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
  await Promise.all([NotificationModel.init(), WaitlistEntryModel.init()]);
});

afterAll(async () => {
  await disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([NotificationModel.deleteMany({}), WaitlistEntryModel.deleteMany({})]);
});

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * DAY_MS);
}

async function seedNotification(readAt: Date | null): Promise<string> {
  const notification = await NotificationModel.create({
    tenantId: new Types.ObjectId(TENANT_A),
    userId: new Types.ObjectId(),
    type: 'pass_granted',
    title: 'Créditos acreditados',
    body: 'Se acreditaron créditos en tu pase.',
    readAt,
  });
  return String(notification._id);
}

async function seedWaitlist(
  status: 'waiting' | 'cancelled' | 'expired' | 'promoted',
  updatedAt: Date,
): Promise<string> {
  const entry = await WaitlistEntryModel.create({
    tenantId: new Types.ObjectId(TENANT_A),
    sessionId: new Types.ObjectId(),
    userId: new Types.ObjectId(),
    status,
    joinedAt: updatedAt,
  });

  // `timestamps` would overwrite `updatedAt` on save; go through the native
  // driver to pin the retention clock deterministically.
  await WaitlistEntryModel.collection.updateOne({ _id: entry._id }, { $set: { updatedAt } });

  return String(entry._id);
}

describe('notification retention', () => {
  it('removes only read notifications older than the 90-day window', async () => {
    const oldRead = await seedNotification(daysAgo(100));
    const recentRead = await seedNotification(daysAgo(10));
    const unread = await seedNotification(null);

    const deleted = await purgeReadNotifications(notificationRetentionCutoff());

    expect(deleted).toBe(1);
    expect(await NotificationModel.findById(oldRead)).toBeNull();
    expect(await NotificationModel.findById(recentRead)).not.toBeNull();
    expect(await NotificationModel.findById(unread)).not.toBeNull();
  });
});

describe('waitlist retention', () => {
  it('purges only old terminal rows and keeps waiting entries', async () => {
    const oldCancelled = await seedWaitlist('cancelled', daysAgo(100));
    const oldExpired = await seedWaitlist('expired', daysAgo(120));
    const oldPromoted = await seedWaitlist('promoted', daysAgo(95));
    const recentCancelled = await seedWaitlist('cancelled', daysAgo(10));
    const oldWaiting = await seedWaitlist('waiting', daysAgo(120));

    const deleted = await purgeTerminalWaitlistEntries(waitlistRetentionCutoff());

    expect(deleted).toBe(3);
    expect(await WaitlistEntryModel.findById(oldCancelled)).toBeNull();
    expect(await WaitlistEntryModel.findById(oldExpired)).toBeNull();
    expect(await WaitlistEntryModel.findById(oldPromoted)).toBeNull();
    expect(await WaitlistEntryModel.findById(recentCancelled)).not.toBeNull();
    expect(await WaitlistEntryModel.findById(oldWaiting)).not.toBeNull();
  });
});
