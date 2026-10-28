import type { HydratedDocument, Types } from 'mongoose';

import { AppError } from '../../errors/app-error.js';
import { TenantCounterModel } from '../../models/tenant-counter.js';
import { UserModel, type User } from '../../models/user.js';

/** Counter key that holds the member sequence for a tenant. */
export const MEMBER_NUMBER_KEY = 'memberNumber';

const MAX_ALLOCATION_ATTEMPTS = 3;

/** MongoDB duplicate-key error, raised when two upserts race on first use. */
function isDuplicateKey(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 11000
  );
}

/**
 * Allocate the next member number for a tenant.
 *
 * The counter is bumped with one atomic `$inc` upsert, never with a `max()`
 * scan, so concurrent provisioning cannot hand out the same number. The retry
 * only covers the first-use race where two upserts try to insert the counter
 * document at the same time.
 */
export async function allocateMemberNumber(tenantId: Types.ObjectId): Promise<number> {
  for (let attempt = 1; attempt <= MAX_ALLOCATION_ATTEMPTS; attempt += 1) {
    try {
      const counter = await TenantCounterModel.findOneAndUpdate(
        { tenantId, key: MEMBER_NUMBER_KEY },
        { $inc: { seq: 1 } },
        { upsert: true, returnDocument: 'after' },
      ).lean();

      if (counter) return counter.seq;
    } catch (error) {
      if (!isDuplicateKey(error) || attempt === MAX_ALLOCATION_ATTEMPTS) {
        throw error;
      }
    }
  }

  throw new AppError(500, 'MEMBER_NUMBER_FAILED', 'No se pudo asignar el número de socio');
}

/**
 * Ensure a provisioned member holds a number.
 *
 * Only active members with a tenant participate: staff and pending accounts are
 * skipped. The write is conditional on the field still being empty, so a number
 * is assigned exactly once even if two logins race. Already-numbered members are
 * left untouched.
 */
export async function ensureMemberNumber(user: HydratedDocument<User>): Promise<void> {
  if (!user.tenantId || !user.roles.includes('member') || user.memberNumber != null) {
    return;
  }

  const memberNumber = await allocateMemberNumber(user.tenantId);

  const result = await UserModel.updateOne(
    {
      _id: user._id,
      $or: [{ memberNumber: { $exists: false } }, { memberNumber: null }],
    },
    { $set: { memberNumber } },
  );

  if (result.modifiedCount > 0) {
    user.memberNumber = memberNumber;
  }
}
