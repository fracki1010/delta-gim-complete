import type { Schema } from 'mongoose';
import { describe, expect, it } from 'vitest';

import { ActivityModel } from '../../src/models/activity.js';
import { BookingModel } from '../../src/models/booking.js';
import { FeePaymentModel } from '../../src/models/fee-payment.js';
import { InvitationModel } from '../../src/models/invitation.js';
import { MembershipModel } from '../../src/models/membership.js';
import { NotificationModel } from '../../src/models/notification.js';
import { PassModel } from '../../src/models/pass.js';
import { RefreshTokenModel } from '../../src/models/refresh-token.js';
import { ScheduledSessionModel } from '../../src/models/scheduled-session.js';
import { TenantCounterModel } from '../../src/models/tenant-counter.js';
import { TenantSettingsModel } from '../../src/models/tenant-settings.js';
import { UserModel } from '../../src/models/user.js';
import { WaitlistEntryModel } from '../../src/models/waitlist-entry.js';

type SchemaIndex = [Record<string, number>, Record<string, unknown>];

function indexesOf(schema: Schema): SchemaIndex[] {
  return schema.indexes() as unknown as SchemaIndex[];
}

function findIndex(schema: Schema, fields: Record<string, number>): SchemaIndex | undefined {
  const wanted = JSON.stringify(fields);
  return indexesOf(schema).find(([key]) => JSON.stringify(key) === wanted);
}

describe('User model', () => {
  it('makes the Google subject a unique sparse key', () => {
    const index = findIndex(UserModel.schema, { googleId: 1 });

    expect(index?.[1]).toMatchObject({ unique: true, sparse: true });
  });

  it('makes email a unique index', () => {
    expect(findIndex(UserModel.schema, { email: 1 })?.[1]).toMatchObject({ unique: true });
  });

  it('declares the tenant/role compound index', () => {
    expect(findIndex(UserModel.schema, { tenantId: 1, roles: 1 })).toBeDefined();
  });

  it('keeps member numbers unique per tenant and skips unnumbered accounts', () => {
    const index = findIndex(UserModel.schema, { tenantId: 1, memberNumber: 1 });

    expect(index?.[1]).toMatchObject({
      unique: true,
      partialFilterExpression: { memberNumber: { $type: 'number' } },
    });
  });

  it('keeps QR tokens globally unique and skips accounts without one', () => {
    const index = findIndex(UserModel.schema, { qrToken: 1 });

    expect(index?.[1]).toMatchObject({
      unique: true,
      partialFilterExpression: { qrToken: { $type: 'string' } },
    });
  });

  it('defaults new users to pending with no roles', () => {
    const user = new UserModel({ googleId: 'g-1', email: 'A@Example.com', name: 'A' });

    expect(user.status).toBe('pending');
    expect(user.roles).toEqual([]);
    expect(user.email).toBe('a@example.com');
  });
});

describe('Invitation model', () => {
  it('is unique per tenant and email', () => {
    const index = findIndex(InvitationModel.schema, { tenantId: 1, email: 1 });

    expect(index?.[1]).toMatchObject({ unique: true });
  });

  it('expires documents through a TTL index', () => {
    const index = findIndex(InvitationModel.schema, { expiresAt: 1 });

    expect(index?.[1]).toMatchObject({ expireAfterSeconds: 0 });
  });

  it('defaults to pending and stores email lowercase', () => {
    const invitation = new InvitationModel({
      email: 'Coach@Example.com',
      tenantId: '507f1f77bcf86cd799439011',
      role: 'coach',
      expiresAt: new Date(),
    });

    expect(invitation.status).toBe('pending');
    expect(invitation.email).toBe('coach@example.com');
  });
});

describe('Activity model', () => {
  it('declares the catalog listing and name indexes', () => {
    expect(
      findIndex(ActivityModel.schema, { tenantId: 1, isActive: 1, category: 1 }),
    ).toBeDefined();
    expect(findIndex(ActivityModel.schema, { tenantId: 1, name: 1 })).toBeDefined();
  });

  it('defaults new activities to active', () => {
    const activity = new ActivityModel({
      tenantId: '64b7f0c2f1a2b3c4d5e6f701',
      name: 'CrossFit',
      category: 'cross',
      durationMinutes: 60,
      defaultCapacity: 12,
    });

    expect(activity.isActive).toBe(true);
    expect(activity.creditCost).toBeNull();
  });
});

describe('ScheduledSession model', () => {
  it('declares agenda, status, activity, and coach indexes', () => {
    expect(findIndex(ScheduledSessionModel.schema, { tenantId: 1, startAt: 1 })).toBeDefined();
    expect(
      findIndex(ScheduledSessionModel.schema, { tenantId: 1, status: 1, startAt: 1 }),
    ).toBeDefined();
    expect(
      findIndex(ScheduledSessionModel.schema, { tenantId: 1, activityId: 1, startAt: 1 }),
    ).toBeDefined();
    expect(
      findIndex(ScheduledSessionModel.schema, { tenantId: 1, coachId: 1, startAt: 1 }),
    ).toBeDefined();
  });

  it('makes the occurrence tuple unique so generation can never duplicate a slot', () => {
    const index = findIndex(ScheduledSessionModel.schema, {
      tenantId: 1,
      activityId: 1,
      coachId: 1,
      startAt: 1,
    });

    expect(index?.[1]).toMatchObject({ unique: true });
  });

  it('stores occurrences in the sessions collection with safe defaults', () => {
    const session = new ScheduledSessionModel({
      tenantId: '64b7f0c2f1a2b3c4d5e6f701',
      activityId: '64b7f0c2f1a2b3c4d5e6f702',
      startAt: new Date('2026-01-05T12:00:00.000Z'),
      endAt: new Date('2026-01-05T13:00:00.000Z'),
      timezone: 'America/New_York',
      capacity: 12,
    });

    expect(ScheduledSessionModel.collection.name).toBe('sessions');
    expect(session.coachId).toBeNull();
    expect(session.bookedCount).toBe(0);
    expect(session.status).toBe('scheduled');
    expect(session.source).toBe('manual');
  });
});

describe('RefreshToken model', () => {
  it('makes the token hash unique', () => {
    expect(findIndex(RefreshTokenModel.schema, { tokenHash: 1 })?.[1]).toMatchObject({
      unique: true,
    });
  });

  it('indexes family and user lookups', () => {
    expect(findIndex(RefreshTokenModel.schema, { familyId: 1 })).toBeDefined();
    expect(findIndex(RefreshTokenModel.schema, { userId: 1 })).toBeDefined();
  });

  it('expires documents through a TTL index', () => {
    expect(findIndex(RefreshTokenModel.schema, { expiresAt: 1 })?.[1]).toMatchObject({
      expireAfterSeconds: 0,
    });
  });
});

describe('Booking model', () => {
  it('is unique per session and member', () => {
    const index = findIndex(BookingModel.schema, { sessionId: 1, userId: 1 });

    expect(index?.[1]).toMatchObject({ unique: true });
  });

  it('declares member-history and roster indexes', () => {
    expect(
      findIndex(BookingModel.schema, { tenantId: 1, userId: 1, status: 1, createdAt: -1 }),
    ).toBeDefined();
    expect(findIndex(BookingModel.schema, { tenantId: 1, sessionId: 1, status: 1 })).toBeDefined();
    expect(
      findIndex(BookingModel.schema, { tenantId: 1, sessionId: 1, status: 1, userId: 1 }),
    ).toBeDefined();
  });

  it('defaults new bookings to booked with a bookedAt timestamp', () => {
    const booking = new BookingModel({
      tenantId: '64b7f0c2f1a2b3c4d5e6f701',
      sessionId: '64b7f0c2f1a2b3c4d5e6f702',
      userId: '64b7f0c2f1a2b3c4d5e6f703',
    });

    expect(booking.status).toBe('booked');
    expect(booking.bookedAt).toBeInstanceOf(Date);
    expect(booking.membershipId).toBeNull();
  });
});

describe('FeePayment model', () => {
  it('declares the cash-register and member-history indexes', () => {
    expect(findIndex(FeePaymentModel.schema, { tenantId: 1, paidAt: -1 })).toBeDefined();
    expect(findIndex(FeePaymentModel.schema, { tenantId: 1, userId: 1, paidAt: -1 })).toBeDefined();
  });

  it('requires a non-negative amount and a YYYY-MM period', async () => {
    const payment = new FeePaymentModel({
      tenantId: '64b7f0c2f1a2b3c4d5e6f701',
      userId: '64b7f0c2f1a2b3c4d5e6f702',
      amount: 1000,
      period: '2026-10',
    });

    await expect(payment.validate()).resolves.toBeUndefined();
    expect(payment.paidAt).toBeInstanceOf(Date);
    expect(payment.receivedBy).toBeNull();
    expect(payment.concept).toBe('cuota');

    payment.amount = -1;
    await expect(payment.validate()).rejects.toBeDefined();

    payment.amount = 0;
    payment.period = '2026-1';
    await expect(payment.validate()).rejects.toBeDefined();
  });

  it('accepts a credit-package sale and rejects an unknown concept', async () => {
    const sale = new FeePaymentModel({
      tenantId: '64b7f0c2f1a2b3c4d5e6f701',
      userId: '64b7f0c2f1a2b3c4d5e6f702',
      concept: 'credits',
      amount: 20000,
      period: '2026-10',
    });

    await expect(sale.validate()).resolves.toBeUndefined();
    expect(sale.concept).toBe('credits');

    sale.concept = 'unknown' as never;
    await expect(sale.validate()).rejects.toBeDefined();
  });
});

describe('Pass model', () => {
  it('declares the active-pass lookup and member-history indexes', () => {
    expect(findIndex(PassModel.schema, { tenantId: 1, userId: 1, expiresAt: 1 })).toBeDefined();
    expect(findIndex(PassModel.schema, { tenantId: 1, userId: 1, createdAt: -1 })).toBeDefined();
  });

  it('defaults to a pack and rejects a negative balance', async () => {
    const pass = new PassModel({
      tenantId: '64b7f0c2f1a2b3c4d5e6f701',
      userId: '64b7f0c2f1a2b3c4d5e6f702',
      remaining: 5,
      granted: 5,
      expiresAt: new Date('2030-01-01T00:00:00.000Z'),
      grantedBy: '64b7f0c2f1a2b3c4d5e6f703',
    });

    expect(pass.type).toBe('pack');
    await expect(pass.validate()).resolves.toBeUndefined();

    pass.remaining = -1;
    await expect(pass.validate()).rejects.toBeDefined();
  });
});

describe('Membership model', () => {
  it('declares the active-plan and status indexes', () => {
    expect(findIndex(MembershipModel.schema, { tenantId: 1, userId: 1, endsAt: 1 })).toBeDefined();
    expect(findIndex(MembershipModel.schema, { tenantId: 1, userId: 1, status: 1 })).toBeDefined();
  });

  it('defaults to a monthly active plan', () => {
    const membership = new MembershipModel({
      tenantId: '64b7f0c2f1a2b3c4d5e6f701',
      userId: '64b7f0c2f1a2b3c4d5e6f702',
      startsAt: new Date('2026-10-01T00:00:00.000Z'),
      endsAt: new Date('2026-11-01T00:00:00.000Z'),
    });

    expect(membership.plan).toBe('monthly');
    expect(membership.status).toBe('active');
    expect(membership.grantedBy).toBeNull();
  });
});

describe('Notification model', () => {
  it('declares the member inbox and unread indexes', () => {
    expect(
      findIndex(NotificationModel.schema, { tenantId: 1, userId: 1, createdAt: -1 }),
    ).toBeDefined();
    expect(
      findIndex(NotificationModel.schema, { tenantId: 1, userId: 1, readAt: 1, createdAt: -1 }),
    ).toBeDefined();
  });

  it('starts unread and only accepts known types', async () => {
    const notification = new NotificationModel({
      tenantId: '64b7f0c2f1a2b3c4d5e6f701',
      userId: '64b7f0c2f1a2b3c4d5e6f702',
      type: 'pass_granted',
      title: 'Se te otorgaron créditos',
      body: 'Recepción te otorgó 3 créditos.',
    });

    expect(notification.readAt).toBeNull();
    expect(notification.data).toBeUndefined();

    notification.type = 'unknown' as never;
    await expect(notification.validate()).rejects.toBeDefined();
  });
});

describe('TenantCounter model', () => {
  it('is unique per tenant and counter key', () => {
    const index = findIndex(TenantCounterModel.schema, { tenantId: 1, key: 1 });

    expect(index?.[1]).toMatchObject({ unique: true });
  });

  it('starts the sequence at zero', () => {
    const counter = new TenantCounterModel({
      tenantId: '64b7f0c2f1a2b3c4d5e6f701',
      key: 'memberNumber',
    });

    expect(counter.seq).toBe(0);
  });
});

describe('TenantSettings model', () => {
  it('keeps one settings document per tenant', () => {
    const index = findIndex(TenantSettingsModel.schema, { tenantId: 1 });

    expect(index?.[1]).toMatchObject({ unique: true });
  });

  it('defaults the support contact fields to null', () => {
    const settings = new TenantSettingsModel({
      tenantId: '64b7f0c2f1a2b3c4d5e6f701',
    });

    expect(settings.whatsappNumber).toBeNull();
    expect(settings.supportHours).toBeNull();
  });

  it('defaults pricing to an unset cuota, one credit per class, and no packages', () => {
    const settings = new TenantSettingsModel({
      tenantId: '64b7f0c2f1a2b3c4d5e6f701',
    });

    expect(settings.cuotaPrice).toBeNull();
    expect(settings.creditsPerClass).toBe(1);
    expect(settings.creditPackages).toEqual([]);
  });
});

describe('WaitlistEntry model', () => {
  it('allows at most one waiting entry per session and member', () => {
    const index = findIndex(WaitlistEntryModel.schema, { sessionId: 1, userId: 1 });

    expect(index?.[1]).toMatchObject({
      unique: true,
      partialFilterExpression: { status: 'waiting' },
    });
  });

  it('declares FIFO and member-history indexes', () => {
    expect(
      findIndex(WaitlistEntryModel.schema, {
        tenantId: 1,
        sessionId: 1,
        status: 1,
        joinedAt: 1,
        _id: 1,
      }),
    ).toBeDefined();
    expect(
      findIndex(WaitlistEntryModel.schema, { tenantId: 1, userId: 1, status: 1, createdAt: -1 }),
    ).toBeDefined();
  });

  it('defaults new entries to waiting at the current instant', () => {
    const entry = new WaitlistEntryModel({
      tenantId: '64b7f0c2f1a2b3c4d5e6f701',
      sessionId: '64b7f0c2f1a2b3c4d5e6f702',
      userId: '64b7f0c2f1a2b3c4d5e6f703',
    });

    expect(entry.status).toBe('waiting');
    expect(entry.joinedAt).toBeInstanceOf(Date);
  });
});
