import type { Types } from 'mongoose';

import { ActivityModel } from '../../models/activity.js';
import type { CreditKind } from '../../models/pass.js';
import { TenantSettingsModel } from '../../models/tenant-settings.js';

/** Cost used when neither the activity nor the tenant configures one. */
export const DEFAULT_CREDITS_PER_CLASS = 1;

/** General credits a personalized class costs when no personal pass is held. */
export const DEFAULT_GENERAL_CREDITS_FOR_PERSONAL = 3;

/**
 * Everything needed to price one seat: the credit family the activity spends
 * plus the tenant fallbacks. Kept as a plain object so booking and waitlist
 * promotion share one read and one decision.
 */
export interface ActivityPricing {
  creditKind: CreditKind;
  creditCost: number | null;
  creditsPerClass: number;
  generalCreditsForPersonal: number;
}

/**
 * Resolve how one seat of an activity is charged.
 *
 * The activity decides the credit family and its override; the tenant supplies
 * the default cost and the general-cost fallback for personalized classes. Both
 * reads are tenant-scoped and `lean`, so a foreign activity id can never leak a
 * price and resolution stays a single round-trip pair. Bookings, on-behalf
 * bookings, and waitlist promotion share this helper so every path charges the
 * same amount for the same class.
 */
export async function resolveActivityPricing(
  tenantId: Types.ObjectId,
  activityId: Types.ObjectId,
): Promise<ActivityPricing> {
  const [activity, settings] = await Promise.all([
    ActivityModel.findOne({ _id: activityId, tenantId }).select('creditKind creditCost').lean(),
    TenantSettingsModel.findOne({ tenantId })
      .select('creditsPerClass generalCreditsForPersonal')
      .lean(),
  ]);

  return {
    // Legacy activities predate the field, so a missing kind is a group class.
    creditKind: activity?.creditKind ?? 'general',
    creditCost: activity?.creditCost ?? null,
    creditsPerClass: settings?.creditsPerClass ?? DEFAULT_CREDITS_PER_CLASS,
    generalCreditsForPersonal:
      settings?.generalCreditsForPersonal ?? DEFAULT_GENERAL_CREDITS_FOR_PERSONAL,
  };
}
