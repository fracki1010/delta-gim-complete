import type { Types } from 'mongoose';

import { ActivityModel } from '../../models/activity.js';
import { TenantSettingsModel } from '../../models/tenant-settings.js';

/** Cost used when neither the activity nor the tenant configures one. */
export const DEFAULT_CREDITS_PER_CLASS = 1;

/**
 * Resolve how many credits one seat of an activity costs.
 *
 * The activity override wins, then the tenant-wide default, then `1`. Both
 * reads are tenant-scoped and `lean`, so a foreign activity id can never leak a
 * price and resolution stays a single round-trip pair. Bookings, on-behalf
 * bookings, and waitlist promotion share this helper so every path charges the
 * same amount for the same class.
 */
export async function resolveCreditCost(
  tenantId: Types.ObjectId,
  activityId: Types.ObjectId,
): Promise<number> {
  const [activity, settings] = await Promise.all([
    ActivityModel.findOne({ _id: activityId, tenantId }).select('creditCost').lean(),
    TenantSettingsModel.findOne({ tenantId }).select('creditsPerClass').lean(),
  ]);

  return activity?.creditCost ?? settings?.creditsPerClass ?? DEFAULT_CREDITS_PER_CLASS;
}
