import { Types } from 'mongoose';

import { UserModel } from '../../models/user.js';
import { toMemberSummary, type MemberSummary } from './users.schemas.js';

/**
 * Resolve member identities for a batch of user ids inside one tenant.
 *
 * A single indexed `$in` query replaces `$lookup`, so roster ordering and
 * derived positions stay untouched. Ids that are missing or owned by another
 * tenant are simply absent from the map and surface as `null` to the caller.
 */
export async function resolveMembers(
  tenantId: Types.ObjectId,
  userIds: readonly Types.ObjectId[],
): Promise<Map<string, MemberSummary>> {
  const members = new Map<string, MemberSummary>();
  const unique = [...new Set(userIds.map((id) => String(id)))];
  if (unique.length === 0) return members;

  const users = await UserModel.find({
    _id: { $in: unique.map((id) => new Types.ObjectId(id)) },
    tenantId,
  })
    .select('name email')
    .lean();

  for (const user of users) {
    members.set(String(user._id), toMemberSummary(user));
  }

  return members;
}
