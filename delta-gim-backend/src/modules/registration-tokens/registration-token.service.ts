import {
  DEFAULT_REGISTRATION_TTL_MS,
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
      const ttlMs = input.expiresInDays
        ? input.expiresInDays * REGISTRATION_DAY_MS
        : DEFAULT_REGISTRATION_TTL_MS;

      const token = await tokens.signRegistrationToken({
        tenantId,
        role: input.role,
        ttlMs,
      });

      return {
        token,
        expiresAt: new Date(Date.now() + ttlMs).toISOString(),
        role: input.role,
      };
    },
  };
}
