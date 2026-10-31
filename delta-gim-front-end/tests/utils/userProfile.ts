import type { UserSummary } from '../../src/features/users/types';

/**
 * Neutral profile fields for directory fixtures. Suites that assert certificate
 * state spread this first and override the relevant branch.
 */
export const EMPTY_PROFILE: Pick<UserSummary, 'memberNumber' | 'medical'> = {
  memberNumber: null,
  medical: { status: 'none', expiresAt: null },
};
