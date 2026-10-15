import type { Role } from '../middleware/require-role.js';

/**
 * Identity claims an actor carries once authentication lands.
 * Extension point only — nothing populates this in the scaffold.
 */
export interface ActorClaims {
  /** Google subject identifier. */
  subject: string;
  email: string;
  tenantId: string;
  role: Role;
}

/**
 * Seam for verifying a Google ID token into `ActorClaims`.
 * Interface only — the real verification flow is out of scope for this slice.
 */
export interface GoogleTokenVerifier {
  verify(idToken: string): Promise<ActorClaims>;
}
