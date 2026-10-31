import { Types } from 'mongoose';

import type { Role, UserStatus } from '../../src/auth/roles.js';
import { ActivityModel } from '../../src/models/activity.js';
import { BookingModel } from '../../src/models/booking.js';
import { MembershipModel, type MembershipStatus } from '../../src/models/membership.js';
import { NotificationModel } from '../../src/models/notification.js';
import { PassModel, type PassType } from '../../src/models/pass.js';
import { ScheduledSessionModel } from '../../src/models/scheduled-session.js';
import { SessionPoolModel } from '../../src/models/session-pool.js';
import { TenantSettingsModel } from '../../src/models/tenant-settings.js';
import { UserModel } from '../../src/models/user.js';
import { WaitlistEntryModel } from '../../src/models/waitlist-entry.js';

export const TENANT_A = '64b7f0c2f1a2b3c4d5e6f701';
export const TENANT_B = '64b7f0c2f1a2b3c4d5e6f702';

export const DAY_MS = 86_400_000;

export function futureDate(offsetDays = 7): Date {
  return new Date(Date.now() + offsetDays * DAY_MS);
}

export function pastDate(offsetHours = 1): Date {
  return new Date(Date.now() - offsetHours * 3_600_000);
}

export interface SeedActivityOptions {
  /** Per-activity override; omit to keep the model default (`null` = inherit). */
  creditCost?: number | null;
}

export async function seedActivity(
  tenantId: string,
  options: SeedActivityOptions = {},
): Promise<string> {
  const activity = await ActivityModel.create({
    tenantId: new Types.ObjectId(tenantId),
    name: 'CrossFit',
    category: 'cross',
    durationMinutes: 60,
    defaultCapacity: 10,
    ...(options.creditCost !== undefined ? { creditCost: options.creditCost } : {}),
  });
  return String(activity._id);
}

export interface SeedTenantSettingsOptions {
  creditsPerClass?: number;
  cuotaPrice?: number | null;
}

/** Persist tenant pricing overrides so cost resolution has something to read. */
export async function seedTenantSettings(
  tenantId: string,
  options: SeedTenantSettingsOptions = {},
): Promise<void> {
  await TenantSettingsModel.create({
    tenantId: new Types.ObjectId(tenantId),
    ...(options.creditsPerClass !== undefined ? { creditsPerClass: options.creditsPerClass } : {}),
    ...(options.cuotaPrice !== undefined ? { cuotaPrice: options.cuotaPrice } : {}),
  });
}

export interface SeedSessionOptions {
  startAt?: Date;
  capacity?: number;
  bookedCount?: number;
  status?: 'scheduled' | 'cancelled';
}

export async function seedSession(
  tenantId: string,
  activityId: string,
  options: SeedSessionOptions = {},
): Promise<string> {
  const startAt = options.startAt ?? futureDate();
  const session = await ScheduledSessionModel.create({
    tenantId: new Types.ObjectId(tenantId),
    activityId: new Types.ObjectId(activityId),
    startAt,
    endAt: new Date(startAt.getTime() + 60 * 60_000),
    timezone: 'America/New_York',
    capacity: options.capacity ?? 10,
    bookedCount: options.bookedCount ?? 0,
    status: options.status ?? 'scheduled',
    ...(options.status === 'cancelled' ? { cancelledAt: new Date() } : {}),
    source: 'manual',
  });
  return String(session._id);
}

export interface SeedBookingOptions {
  status?: 'booked' | 'cancelled' | 'attended' | 'no_show';
  bookedAt?: Date;
}

export async function seedBooking(
  tenantId: string,
  sessionId: string,
  userId: string,
  options: SeedBookingOptions = {},
): Promise<string> {
  const booking = await BookingModel.create({
    tenantId: new Types.ObjectId(tenantId),
    sessionId: new Types.ObjectId(sessionId),
    userId: new Types.ObjectId(userId),
    status: options.status ?? 'booked',
    bookedAt: options.bookedAt ?? new Date(),
  });
  return String(booking._id);
}

export interface SeedUserOptions {
  tenantId: string;
  name: string;
  email: string;
  roles?: Role[];
  status?: UserStatus;
}

/** Persist a user with the id the test token already uses. */
export async function seedUser(userId: string, options: SeedUserOptions): Promise<string> {
  const user = await UserModel.create({
    _id: new Types.ObjectId(userId),
    googleId: `google-${userId}`,
    email: options.email,
    emailVerified: true,
    name: options.name,
    tenantId: new Types.ObjectId(options.tenantId),
    roles: options.roles ?? ['member'],
    status: options.status ?? 'active',
  });
  return String(user._id);
}

export interface SeedWaitlistOptions {
  joinedAt?: Date;
  status?: 'waiting' | 'promoted' | 'cancelled' | 'expired';
}

export async function seedWaitlistEntry(
  tenantId: string,
  sessionId: string,
  userId: string,
  options: SeedWaitlistOptions = {},
): Promise<string> {
  const entry = await WaitlistEntryModel.create({
    tenantId: new Types.ObjectId(tenantId),
    sessionId: new Types.ObjectId(sessionId),
    userId: new Types.ObjectId(userId),
    status: options.status ?? 'waiting',
    joinedAt: options.joinedAt ?? new Date(),
  });
  return String(entry._id);
}

export interface SeedPassOptions {
  credits?: number;
  expiresAt?: Date;
  type?: PassType;
  grantedBy?: string;
}

/** Persist a usable pass bundle for a member. */
export async function seedPass(
  tenantId: string,
  userId: string,
  options: SeedPassOptions = {},
): Promise<string> {
  const credits = options.credits ?? 10;
  const pass = await PassModel.create({
    tenantId: new Types.ObjectId(tenantId),
    userId: new Types.ObjectId(userId),
    remaining: credits,
    granted: credits,
    type: options.type ?? 'pack',
    expiresAt: options.expiresAt ?? futureDate(30),
    grantedBy: new Types.ObjectId(options.grantedBy ?? new Types.ObjectId().toString()),
  });
  return String(pass._id);
}

/** Remove every class-booking document between cases. */
export async function clearBookingData(): Promise<void> {
  await Promise.all([
    PassModel.deleteMany({}),
    MembershipModel.deleteMany({}),
    BookingModel.deleteMany({}),
    WaitlistEntryModel.deleteMany({}),
    ScheduledSessionModel.deleteMany({}),
    SessionPoolModel.deleteMany({}),
    ActivityModel.deleteMany({}),
    TenantSettingsModel.deleteMany({}),
    UserModel.deleteMany({}),
    NotificationModel.deleteMany({}),
  ]);
}

export interface SeedMembershipOptions {
  plan?: string;
  status?: MembershipStatus;
  startsAt?: Date;
  endsAt?: Date;
  grantedBy?: string;
  note?: string;
}

/** Persist a period plan for a member; active for 30 days by default. */
export async function seedMembership(
  tenantId: string,
  userId: string,
  options: SeedMembershipOptions = {},
): Promise<string> {
  const membership = await MembershipModel.create({
    tenantId: new Types.ObjectId(tenantId),
    userId: new Types.ObjectId(userId),
    plan: options.plan ?? 'monthly',
    status: options.status ?? 'active',
    startsAt: options.startsAt ?? pastDate(1),
    endsAt: options.endsAt ?? futureDate(30),
    grantedBy: new Types.ObjectId(options.grantedBy ?? new Types.ObjectId().toString()),
    ...(options.note !== undefined ? { note: options.note } : {}),
  });
  return String(membership._id);
}
