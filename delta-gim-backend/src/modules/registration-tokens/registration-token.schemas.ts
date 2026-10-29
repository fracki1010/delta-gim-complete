import { z } from 'zod';

import { REGISTRATION_ROLES, type RegistrationRole } from '../../auth/tokens.js';

/**
 * Body for `POST /registration-tokens`. The lifetime stays within 1–30 days so a
 * shared QR/link cannot become a permanent role grant.
 */
export const createRegistrationTokenBody = z.object({
  role: z.enum(REGISTRATION_ROLES),
  expiresInDays: z.coerce.number().int().min(1).max(30).optional(),
});

export type CreateRegistrationTokenBody = z.infer<typeof createRegistrationTokenBody>;

/** Public response for a freshly minted registration token. */
export interface RegistrationTokenView {
  token: string;
  expiresAt: string;
  role: RegistrationRole;
}
