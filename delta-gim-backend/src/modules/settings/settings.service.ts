import { Types } from 'mongoose';

import { TenantSettingsModel, type TenantSettings } from '../../models/tenant-settings.js';
import type { SettingsView, UpdateSettingsBody } from './settings.schemas.js';

export interface SettingsService {
  getSettings(tenantId: string): Promise<SettingsView>;
  updateSettings(tenantId: string, input: UpdateSettingsBody): Promise<SettingsView>;
}

function toView(settings: Pick<TenantSettings, 'whatsappNumber' | 'supportHours'>): SettingsView {
  return {
    whatsappNumber: settings.whatsappNumber ?? null,
    supportHours: settings.supportHours ?? null,
  };
}

/**
 * Tenant-scoped display settings.
 *
 * Every read and write filters by the tenant derived from the verified token.
 * A tenant without a settings document gets one created with null values, so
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
    const updates: Partial<Pick<TenantSettings, 'whatsappNumber' | 'supportHours'>> = {};

    // Only present keys are written: `undefined` means "leave untouched", while
    // `null` explicitly clears a value.
    if (input.whatsappNumber !== undefined) {
      updates.whatsappNumber = input.whatsappNumber;
    }
    if (input.supportHours !== undefined) {
      updates.supportHours = input.supportHours;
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
