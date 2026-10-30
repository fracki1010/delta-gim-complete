import { Types } from 'mongoose';

import { TenantSettingsModel, type TenantSettings } from '../../models/tenant-settings.js';
import type { SettingsView, UpdateSettingsBody } from './settings.schemas.js';

export interface SettingsService {
  getSettings(tenantId: string): Promise<SettingsView>;
  updateSettings(tenantId: string, input: UpdateSettingsBody): Promise<SettingsView>;
}

type ViewFields = Pick<
  TenantSettings,
  'whatsappNumber' | 'supportHours' | 'cuotaPrice' | 'creditsPerClass' | 'creditPackages'
>;

function toView(settings: ViewFields): SettingsView {
  return {
    whatsappNumber: settings.whatsappNumber ?? null,
    supportHours: settings.supportHours ?? null,
    cuotaPrice: settings.cuotaPrice ?? null,
    // Documents written before pricing existed lack the field, so the schema
    // default is mirrored here instead of relying on a read-time migration.
    creditsPerClass: settings.creditsPerClass ?? 1,
    creditPackages: settings.creditPackages ?? [],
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
    if (input.cuotaPrice !== undefined) {
      updates.cuotaPrice = input.cuotaPrice;
    }
    if (input.creditsPerClass !== undefined) {
      updates.creditsPerClass = input.creditsPerClass;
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
