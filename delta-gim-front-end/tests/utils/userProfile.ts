import type { UserSummary } from '../../src/features/users/types';

/**
 * Neutral profile fields for directory fixtures. Suites that assert fee or
 * certificate state spread this first and override the relevant branch.
 */
export const EMPTY_PROFILE: Pick<UserSummary, 'memberNumber' | 'membership' | 'medical'> = {
  memberNumber: null,
  membership: { status: 'none', dueDate: null, paidAt: null },
  medical: { status: 'none', expiresAt: null },
};
