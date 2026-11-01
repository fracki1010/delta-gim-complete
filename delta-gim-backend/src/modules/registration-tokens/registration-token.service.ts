import {
  DEFAULT_REGISTRATION_TTL_MS,
  PERMANENT_REGISTRATION_TTL_MS,
  REGISTRATION_DAY_MS,
  type TokenService,
} from '../../auth/tokens.js';
import type {
  CreateRegistrationTokenBody,
  RegistrationTokenView,
} from './registration-token.schemas.js';

export interface RegistrationTokenService {
  create(tenantId: string, input: CreateRegistrationTokenBody): Promise<RegistrationTokenView>;
}

/**
 * Mint signed role-registration tokens. The tenant comes from the verified
 * access token of the requesting admin, never from the request body.
 */
export function createRegistrationTokenService(tokens: TokenService): RegistrationTokenService {
  return {
    async create(tenantId, input) {
      const ttlMs = input.permanent
        ? PERMANENT_REGISTRATION_TTL_MS
        : input.expiresInDays
          ? input.expiresInDays * REGISTRATION_DAY_MS
          : DEFAULT_REGISTRATION_TTL_MS;

      const token = await tokens.signRegistrationToken({
        tenantId,
        role: input.role,
        ttlMs,
      });

      return {
        token,
        // A permanent token keeps a far-future JWT `exp` but advertises no
        // expiry date, so the UI shows "Nunca vence" instead of a countdown.
        expiresAt: input.permanent ? null : new Date(Date.now() + ttlMs).toISOString(),
        role: input.role,
      };
    },
  };
}
