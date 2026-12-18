import { Types } from 'mongoose';

import {
  DEFAULT_TENANT_TIMEZONE,
  TenantSettingsModel,
  type TenantSettings,
} from '../../models/tenant-settings.js';
import type { SettingsView, UpdateSettingsBody } from './settings.schemas.js';

export interface SettingsService {
  getSettings(tenantId: string): Promise<SettingsView>;
  updateSettings(tenantId: string, input: UpdateSettingsBody): Promise<SettingsView>;
}

type ViewFields = Pick<
  TenantSettings,
  | 'whatsappNumber'
  | 'supportHours'
  | 'timezone'
  | 'creditsPerClass'
  | 'generalCreditsForPersonal'
  | 'checkInGraceMinutes'
  | 'bookingCutoffMinutes'
  | 'memberCancelCutoffMinutes'
  | 'memberDailyBookingLimit'
  | 'bookingWindowDays'
  | 'reminderLeadMinutes'
  | 'invitationExpiryDays'
  | 'creditPackages'
>;

function toView(settings: ViewFields): SettingsView {
  return {
    whatsappNumber: settings.whatsappNumber ?? null,
    supportHours: settings.supportHours ?? null,
    // Documents written before the zone existed fall back to the gym default.
    timezone: settings.timezone ?? DEFAULT_TENANT_TIMEZONE,
    // Documents written before pricing existed lack the field, so the schema
    // default is mirrored here instead of relying on a read-time migration.
    creditsPerClass: settings.creditsPerClass ?? 1,
    generalCreditsForPersonal: settings.generalCreditsForPersonal ?? 3,
    // Documents written before the check-in window existed fall back to 60.
    checkInGraceMinutes: settings.checkInGraceMinutes ?? 60,
    // Documents written before the booking cutoff existed close at 60 minutes.
    bookingCutoffMinutes: settings.bookingCutoffMinutes ?? 60,
    memberCancelCutoffMinutes: settings.memberCancelCutoffMinutes ?? null,
    memberDailyBookingLimit: settings.memberDailyBookingLimit ?? null,
    bookingWindowDays: settings.bookingWindowDays ?? null,
    reminderLeadMinutes: settings.reminderLeadMinutes ?? 60,
    invitationExpiryDays: settings.invitationExpiryDays ?? 7,
    // Legacy packages predate `kind`; they belong to the general family.
    creditPackages: (settings.creditPackages ?? []).map((pkg) => ({
      ...pkg,
      kind: pkg.kind ?? 'general',
    })),
  };
}

/**
 * Tenant-scoped display and pricing settings.
 *
 * Every read and write filters by the tenant derived from the verified token.
 * A tenant without a settings document gets one created with defaults, so
 * callers always receive a stable shape instead of a 404.
 */
export function createSettingsService(): SettingsService {
  async function getSettings(tenantId: string): Promise<SettingsView> {
    const tenant = new Types.ObjectId(tenantId);
    const settings = await TenantSettingsModel.findOneAndUpdate(
      { tenantId: tenant },
      { $setOnInsert: { tenantId: tenant } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
    ).lean();

    return toView(settings as TenantSettings);
  }

  async function updateSettings(
    tenantId: string,
    input: UpdateSettingsBody,
  ): Promise<SettingsView> {
    const updates: Partial<ViewFields> = {};

    // Only present keys are written: `undefined` means "leave untouched", while
    // `null` explicitly clears a value. `creditPackages` is replaced wholesale
    // when provided, so the PATCH body always describes the full catalog.
    if (input.whatsappNumber !== undefined) {
      updates.whatsappNumber = input.whatsappNumber;
    }
    if (input.supportHours !== undefined) {
      updates.supportHours = input.supportHours;
    }
    if (input.timezone !== undefined) {
      updates.timezone = input.timezone;
    }
    if (input.creditsPerClass !== undefined) {
      updates.creditsPerClass = input.creditsPerClass;
    }
    if (input.generalCreditsForPersonal !== undefined) {
      updates.generalCreditsForPersonal = input.generalCreditsForPersonal;
    }
    if (input.checkInGraceMinutes !== undefined) {
      updates.checkInGraceMinutes = input.checkInGraceMinutes;
    }
    if (input.bookingCutoffMinutes !== undefined) {
      updates.bookingCutoffMinutes = input.bookingCutoffMinutes;
    }
    if (input.bookingWindowDays !== undefined) {
      updates.bookingWindowDays = input.bookingWindowDays;
    }
    if (input.memberCancelCutoffMinutes !== undefined) {
      updates.memberCancelCutoffMinutes = input.memberCancelCutoffMinutes;
    }
    if (input.memberDailyBookingLimit !== undefined) {
      updates.memberDailyBookingLimit = input.memberDailyBookingLimit;
    }
    if (input.reminderLeadMinutes !== undefined) {
      updates.reminderLeadMinutes = input.reminderLeadMinutes;
    }
    if (input.invitationExpiryDays !== undefined) {
      updates.invitationExpiryDays = input.invitationExpiryDays;
    }
    if (input.creditPackages !== undefined) {
      updates.creditPackages = input.creditPackages;
    }

    if (Object.keys(updates).length === 0) {
      return getSettings(tenantId);
    }

    const settings = await TenantSettingsModel.findOneAndUpdate(
      { tenantId: new Types.ObjectId(tenantId) },
      { $set: updates },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
    ).lean();

    return toView(settings as TenantSettings);
  }

  return { getSettings, updateSettings };
}
