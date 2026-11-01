import { z } from 'zod';

import { REGISTRATION_ROLES, type RegistrationRole } from '../../auth/tokens.js';

/**
 * Body for `POST /registration-tokens`. Time-limited lifetimes stay within 1–30
 * days so a shared QR/link cannot become a permanent role grant. A `permanent`
 * token is the deliberate exception: it never expires, but it is members-only so
 * a printed welcome QR can never hand out a staff role forever.
 */
export const createRegistrationTokenBody = z
  .object({
    role: z.enum(REGISTRATION_ROLES),
    expiresInDays: z.coerce.number().int().min(1).max(30).optional(),
    permanent: z.boolean().default(false),
  })
  .refine((body) => !body.permanent || body.role === 'member', {
    message: 'Los enlaces permanentes son solo para socios',
    path: ['role'],
  });

export type CreateRegistrationTokenBody = z.infer<typeof createRegistrationTokenBody>;

const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;

/** A single invite is revoked by its own id. */
export const registrationTokenParams = z.object({
  id: z.string().regex(OBJECT_ID_PATTERN, 'debe ser un ObjectId de Mongo'),
});

export type RegistrationTokenParams = z.infer<typeof registrationTokenParams>;

/** Public response for a freshly minted registration token. */
export interface RegistrationTokenView {
  token: string;
  /** ISO expiry, or `null` when the token never expires (permanent member link). */
  expiresAt: string | null;
  role: RegistrationRole;
}

/**
 * Admin-facing invite row. The raw token is never returned because only its
 * hash is stored; this row describes the credential, not the secret.
 */
export interface RegistrationInviteView {
  id: string;
  role: RegistrationRole;
  createdBy: string;
  createdAt: string;
  /** ISO expiry, or `null` when the invite never expires. */
  expiresAt: string | null;
  uses: number;
  /** `null` when the invite has no usage cap. */
  maxUses: number | null;
  /** ISO revocation instant, or `null` while the invite is live. */
  revokedAt: string | null;
  /** Whether the invite can still grant a role right now. */
  active: boolean;
}
