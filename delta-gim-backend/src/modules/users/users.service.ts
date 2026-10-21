import { Types } from 'mongoose';

import { UserModel } from '../../models/user.js';
import { toUserSummary, type ListUsersQuery, type UserSummary } from './users.schemas.js';

export interface UserService {
  list(tenantId: string, query: ListUsersQuery): Promise<UserSummary[]>;
}

/** Escape user input before building a case-insensitive regex. */
function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Tenant-scoped user directory.
 *
 * Every query filters by the tenant derived from the verified access token.
 * Only identity fields are selected, so credentials and Google subjects never
 * reach the query result in the first place.
 */
export function createUserService(): UserService {
  return {
    async list(tenantId, query) {
      const filter: Record<string, unknown> = {
        tenantId: new Types.ObjectId(tenantId),
      };

      if (query.roles && query.roles.length > 0) {
        filter.roles = { $in: query.roles };
      }

      if (query.search) {
        const pattern = new RegExp(escapeRegex(query.search), 'i');
        filter.$or = [{ name: pattern }, { email: pattern }];
      }

      const users = await UserModel.find(filter)
        .select('name email roles status')
        .sort({ name: 1, _id: 1 })
        .limit(query.limit)
        .lean();

      return users.map((user) => toUserSummary(user));
    },
  };
}
