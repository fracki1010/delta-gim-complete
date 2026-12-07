import { UserModel } from '../../models/user.js';

/** How long health data is kept after a member is disabled. See docs/retention.md. */
export const HEALTH_RETENTION_MONTHS = 12;

/** Cutoff for the 12-month health-data retention policy. */
export function healthRetentionCutoff(now = new Date()): Date {
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - HEALTH_RETENTION_MONTHS);
  return cutoff;
}

/**
 * Clear health data of members disabled before the cutoff.
 *
 * Only `healthRecord` and `medicalExpiresAt` are removed. The account stays so
 * history and audit references keep resolving. Accounts without a `disabledAt`
 * (disabled before this field existed) are skipped. Returns the modified count.
 */
export async function purgeExpiredHealthRecords(
  cutoff: Date = healthRetentionCutoff(),
): Promise<number> {
  const result = await UserModel.updateMany(
    {
      status: 'disabled',
      disabledAt: { $lt: cutoff },
      $or: [{ healthRecord: { $ne: null } }, { medicalExpiresAt: { $ne: null } }],
    },
    { $set: { healthRecord: null, medicalExpiresAt: null } },
  );

  return result.modifiedCount ?? 0;
}
