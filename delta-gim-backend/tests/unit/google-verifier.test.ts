import { describe, expect, it, vi } from 'vitest';

import {
  createGoogleTokenVerifier,
  mapGooglePayload,
  type GoogleIdTokenPayload,
  type IdTokenVerifierClient,
} from '../../src/auth/google-verifier.js';

function clientReturning(payload: GoogleIdTokenPayload | undefined): IdTokenVerifierClient {
  return {
    verifyIdToken: vi.fn().mockResolvedValue({ getPayload: () => payload }),
  };
}

describe('mapGooglePayload', () => {
  it('maps verified claims into the domain identity', () => {
    const identity = mapGooglePayload({
      sub: 'google-123',
      email: 'Coach@Example.com',
      email_verified: true,
      name: 'Coach Carter',
      given_name: 'Coach',
      family_name: 'Carter',
      picture: 'https://example.com/avatar.png',
    });

    expect(identity).toEqual({
      googleId: 'google-123',
      email: 'coach@example.com',
      emailVerified: true,
      name: 'Coach Carter',
      givenName: 'Coach',
      familyName: 'Carter',
      avatarUrl: 'https://example.com/avatar.png',
    });
  });

  it('falls back to the email when no display name is present', () => {
    const identity = mapGooglePayload({ sub: 'google-123', email: 'member@example.com' });

    expect(identity).toMatchObject({
      name: 'member@example.com',
      emailVerified: false,
    });
  });

  it('rejects payloads without a subject or email', () => {
    expect(() => mapGooglePayload({ email: 'member@example.com' })).toThrowError(
      expect.objectContaining({ status: 401, code: 'AUTH_INVALID' }),
    );
    expect(() => mapGooglePayload({ sub: 'google-123' })).toThrowError(
      expect.objectContaining({ status: 401, code: 'AUTH_INVALID' }),
    );
    expect(() => mapGooglePayload(undefined)).toThrowError(
      expect.objectContaining({ status: 401, code: 'AUTH_INVALID' }),
    );
  });
});

describe('createGoogleTokenVerifier', () => {
  it('verifies against the configured audience and returns the identity', async () => {
    const client = clientReturning({
      sub: 'google-123',
      email: 'owner@example.com',
      email_verified: true,
      name: 'Owner',
    });
    const verifier = createGoogleTokenVerifier('client-id.apps.googleusercontent.com', client);

    const identity = await verifier.verify('raw-id-token');

    expect(client.verifyIdToken).toHaveBeenCalledWith({
      idToken: 'raw-id-token',
      audience: 'client-id.apps.googleusercontent.com',
    });
    expect(identity.googleId).toBe('google-123');
  });

  it('normalizes verification failures to an opaque 401', async () => {
    const client: IdTokenVerifierClient = {
      verifyIdToken: vi.fn().mockRejectedValue(new Error('audience mismatch: secret detail')),
    };
    const verifier = createGoogleTokenVerifier('client-id', client);

    await expect(verifier.verify('bad-token')).rejects.toMatchObject({
      status: 401,
      code: 'AUTH_INVALID',
      message: 'Token de identidad de Google no válido',
    });
  });

  it('requires a client id', () => {
    expect(() => createGoogleTokenVerifier('', clientReturning(undefined))).toThrowError(
      /GOOGLE_CLIENT_ID/,
    );
  });
});
