import { OAuth2Client } from 'google-auth-library';

import { AppError } from '../errors/app-error.js';
import type { GoogleIdentity, GoogleTokenVerifier } from './google-token-verifier.js';

/** Subset of the Google ID token payload this backend consumes. */
export interface GoogleIdTokenPayload {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  given_name?: string;
  family_name?: string;
  picture?: string;
}

/**
 * The slice of `OAuth2Client` needed to verify a token. Keeping it narrow lets
 * unit tests inject a stub and guarantees no test reaches Google.
 */
export interface IdTokenVerifierClient {
  verifyIdToken(options: {
    idToken: string;
    audience: string;
  }): Promise<{ getPayload(): GoogleIdTokenPayload | undefined }>;
}

const INVALID_TOKEN_MESSAGE = 'Token de identidad de Google no válido';

/** Map verified Google claims to the domain identity, rejecting missing keys. */
export function mapGooglePayload(payload: GoogleIdTokenPayload | undefined): GoogleIdentity {
  if (!payload?.sub || !payload.email) {
    throw new AppError(401, 'AUTH_INVALID', INVALID_TOKEN_MESSAGE);
  }

  return {
    googleId: payload.sub,
    email: payload.email.toLowerCase(),
    emailVerified: payload.email_verified === true,
    name: payload.name?.trim() || payload.email,
    ...(payload.given_name ? { givenName: payload.given_name } : {}),
    ...(payload.family_name ? { familyName: payload.family_name } : {}),
    ...(payload.picture ? { avatarUrl: payload.picture } : {}),
  };
}

/**
 * Create the Google verifier bound to `GOOGLE_CLIENT_ID`.
 *
 * `verifyIdToken` validates the signature, issuer, expiry, and audience before
 * the payload is read. Every failure is normalized to an opaque `401` so token
 * contents and library details never leak to the client.
 */
export function createGoogleTokenVerifier(
  clientId: string,
  client: IdTokenVerifierClient = new OAuth2Client(clientId),
): GoogleTokenVerifier {
  if (!clientId) {
    throw new Error('GOOGLE_CLIENT_ID is required to verify Google ID tokens');
  }

  return {
    async verify(idToken) {
      let payload: GoogleIdTokenPayload | undefined;

      try {
        const ticket = await client.verifyIdToken({ idToken, audience: clientId });
        payload = ticket.getPayload();
      } catch {
        throw new AppError(401, 'AUTH_INVALID', INVALID_TOKEN_MESSAGE);
      }

      return mapGooglePayload(payload);
    },
  };
}
