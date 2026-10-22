import { Types } from 'mongoose';

import { UserModel } from '../../models/user.js';

/** Display identity attached to a session so agenda reads avoid extra round-trips. */
export interface CoachSummary {
  id: string;
  name: string;
  avatarUrl: string | null;
}

export interface CoachLike {
  _id: Types.ObjectId;
  name: string;
  avatarUrl?: string | null;
}

export function toCoachSummary(coach: CoachLike): CoachSummary {
  return {
    id: String(coach._id),
    name: coach.name,
    avatarUrl: coach.avatarUrl ?? null,
  };
}

/**
 * Resolve coach identities for a batch of user ids inside one tenant.
 *
 * Mirrors the roster member lookup: one indexed `$in` query replaces
 * `$lookup`, and ids that are missing or owned by another tenant stay absent
 * from the map so the caller can render a null coach. Tenant scoping keeps the
 * agenda from ever exposing another gym's staff.
 */
export async function resolveCoaches(
  tenantId: Types.ObjectId,
  coachIds: readonly Types.ObjectId[],
): Promise<Map<string, CoachSummary>> {
  const coaches = new Map<string, CoachSummary>();
  const unique = [...new Set(coachIds.map((id) => String(id)))];
  if (unique.length === 0) return coaches;

  const users = await UserModel.find({
    _id: { $in: unique.map((id) => new Types.ObjectId(id)) },
    tenantId,
  })
    .select('name avatarUrl')
    .lean();

  for (const user of users) {
    coaches.set(String(user._id), toCoachSummary(user));
  }

  return coaches;
}
