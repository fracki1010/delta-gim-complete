/**
 * Verified Google identity, mapped from a Google Identity Services `id_token`.
 * This is the only identity source for a new session; tenant and role are
 * decided later by provisioning.
 */
export interface GoogleIdentity {
  /** Google subject identifier — the stable identity key. */
  googleId: string;
  email: string;
  emailVerified: boolean;
  name: string;
  givenName?: string;
  familyName?: string;
  avatarUrl?: string;
}

/**
 * Seam for verifying a Google ID token into a `GoogleIdentity`.
 * Tests inject a stub; nothing in the suite may call Google.
 */
export interface GoogleTokenVerifier {
  verify(idToken: string): Promise<GoogleIdentity>;
}
