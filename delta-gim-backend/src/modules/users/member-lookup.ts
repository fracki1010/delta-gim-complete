import { Types } from 'mongoose';

import { openHealthRecord } from '../../lib/health-data.js';
import { UserModel } from '../../models/user.js';
import {
  hasMedicalAlert,
  toMemberSummary,
  type HealthRecordLike,
  type MemberSummary,
} from './users.schemas.js';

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

/** A roster identity plus the medical flag derived from the member record. */
export interface RosterMember {
  member: MemberSummary;
  medicalAlert: boolean;
}

/**
 * Resolve member identities and the medical alert for a session roster.
 *
 * The `healthRecord` projection stays server-side: coaches receive a boolean
 * flag, never the underlying conditions, allergies, or emergency contacts.
 */
export async function resolveRosterMembers(
  tenantId: Types.ObjectId,
  userIds: readonly Types.ObjectId[],
): Promise<Map<string, RosterMember>> {
  const members = new Map<string, RosterMember>();
  const unique = [...new Set(userIds.map((id) => String(id)))];
  if (unique.length === 0) return members;

  const users = await UserModel.find({
    _id: { $in: unique.map((id) => new Types.ObjectId(id)) },
    tenantId,
  })
    .select('name email healthRecord')
    .lean();

  for (const user of users) {
    members.set(String(user._id), {
      member: toMemberSummary(user),
      medicalAlert: hasMedicalAlert(openHealthRecord(user.healthRecord) as HealthRecordLike | null),
    });
  }

  return members;
}
