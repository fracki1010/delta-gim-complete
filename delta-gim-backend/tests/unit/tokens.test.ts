import { describe, expect, it } from 'vitest';

import {
  PERMANENT_REGISTRATION_TTL_MS,
  createTokenService,
  hashToken,
  parseDuration,
} from '../../src/auth/tokens.js';
import type { AccessTokenInput } from '../../src/auth/tokens.js';

const accessSecret = 'a'.repeat(32);
const refreshSecret = 'b'.repeat(32);

const baseConfig = {
  accessSecret,
  refreshSecret,
  accessTtlMs: 15 * 60 * 1_000,
  refreshTtlMs: 7 * 24 * 60 * 60 * 1_000,
};

const accessInput: AccessTokenInput = {
  userId: '507f1f77bcf86cd799439011',
  email: 'coach@example.com',
  name: 'Coach Carter',
  avatarUrl: 'https://example.com/avatar.png',
  tenantId: '507f1f77bcf86cd799439012',
  role: 'coach',
  roles: ['member', 'coach'],
  status: 'active',
};

describe('parseDuration', () => {
  it('converts supported units into milliseconds', () => {
    expect(parseDuration('500ms')).toBe(500);
    expect(parseDuration('30s')).toBe(30_000);
    expect(parseDuration('15m')).toBe(900_000);
    expect(parseDuration('1h')).toBe(3_600_000);
    expect(parseDuration('7d')).toBe(604_800_000);
  });

  it('rejects unknown units and malformed values', () => {
    expect(() => parseDuration('15 minutes')).toThrowError(RangeError);
    expect(() => parseDuration('1w')).toThrowError(RangeError);
    expect(() => parseDuration('')).toThrowError(RangeError);
  });
});

describe('access tokens', () => {
  const service = createTokenService(baseConfig);

  it('round-trips actor claims for the access token type', async () => {
    const token = await service.signAccessToken(accessInput);
    const claims = await service.verifyAccessToken(token);

    expect(claims).toMatchObject({
      sub: accessInput.userId,
      email: accessInput.email,
      name: accessInput.name,
      avatarUrl: accessInput.avatarUrl,
      tenantId: accessInput.tenantId,
      role: 'coach',
      roles: ['member', 'coach'],
      status: 'active',
      typ: 'access',
    });
    expect(claims.jti).toHaveLength(36);
    expect(claims.exp).toBeGreaterThan(claims.iat);
  });

  it('normalizes a missing tenant to null', async () => {
    const token = await service.signAccessToken({ ...accessInput, tenantId: undefined });
    const claims = await service.verifyAccessToken(token);

    expect(claims.tenantId).toBeNull();
  });

  it('round-trips the optional member number', async () => {
    const token = await service.signAccessToken({ ...accessInput, memberNumber: 42 });
    const claims = await service.verifyAccessToken(token);

    expect(claims.memberNumber).toBe(42);
  });

  it('omits the member number when the actor has none', async () => {
    const token = await service.signAccessToken(accessInput);
    const claims = await service.verifyAccessToken(token);

    expect(claims.memberNumber).toBeUndefined();
  });

  it('rejects a token signed with another secret', async () => {
    const other = createTokenService({ ...baseConfig, accessSecret: 'z'.repeat(32) });
    const token = await other.signAccessToken(accessInput);

    await expect(service.verifyAccessToken(token)).rejects.toMatchObject({
      status: 401,
      code: 'AUTH_INVALID',
    });
  });

  it('rejects a token from a different issuer', async () => {
    const other = createTokenService({ ...baseConfig, issuer: 'another-issuer' });
    const token = await other.signAccessToken(accessInput);

    await expect(service.verifyAccessToken(token)).rejects.toMatchObject({
      status: 401,
      code: 'AUTH_INVALID',
    });
  });

  it('rejects a malformed token', async () => {
    await expect(service.verifyAccessToken('not-a-jwt')).rejects.toMatchObject({
      status: 401,
      code: 'AUTH_INVALID',
    });
  });

  it('reports expiry with AUTH_EXPIRED', async () => {
    const expired = createTokenService({ ...baseConfig, accessTtlMs: -60_000 });
    const token = await expired.signAccessToken(accessInput);

    await expect(service.verifyAccessToken(token)).rejects.toMatchObject({
      status: 401,
      code: 'AUTH_EXPIRED',
    });
  });
});

describe('refresh tokens', () => {
  const service = createTokenService(baseConfig);

  it('round-trips the rotation family', async () => {
    const token = await service.signRefreshToken({
      userId: accessInput.userId,
      tenantId: accessInput.tenantId,
      familyId: 'family-1',
    });
    const claims = await service.verifyRefreshToken(token);

    expect(claims).toMatchObject({
      sub: accessInput.userId,
      tenantId: accessInput.tenantId,
      familyId: 'family-1',
      typ: 'refresh',
    });
    expect(claims.exp).toBeGreaterThan(claims.iat);
  });

  it('does not accept an access token as a refresh token', async () => {
    const token = await service.signAccessToken(accessInput);

    await expect(service.verifyRefreshToken(token)).rejects.toMatchObject({
      status: 401,
      code: 'REFRESH_INVALID',
    });
  });
});

describe('registration tokens', () => {
  const service = createTokenService(baseConfig);
  const tenantId = '507f1f77bcf86cd799439012';

  it('round-trips the tenant, role, and registration type', async () => {
    const token = await service.signRegistrationToken({ tenantId, role: 'coach' });
    const claims = await service.verifyRegistrationToken(token);

    expect(claims).toMatchObject({
      tenantId,
      role: 'coach',
      typ: 'registration',
    });
    expect(claims.typ).toBe('registration');
    expect(claims.jti).toHaveLength(36);
    expect(claims.exp).toBeGreaterThan(claims.iat);
  });

  it('defaults to a 7 day lifetime', async () => {
    const token = await service.signRegistrationToken({ tenantId, role: 'admin' });
    const claims = await service.verifyRegistrationToken(token);

    expect(claims.exp - claims.iat).toBe(7 * 86_400);
  });

  it('honours a per-request lifetime override', async () => {
    const token = await service.signRegistrationToken({
      tenantId,
      role: 'member',
      ttlMs: 2 * 86_400_000,
    });
    const claims = await service.verifyRegistrationToken(token);

    expect(claims.exp - claims.iat).toBe(2 * 86_400);
  });

  it('mints a permanent member token that still verifies', async () => {
    const token = await service.signRegistrationToken({
      tenantId,
      role: 'member',
      ttlMs: PERMANENT_REGISTRATION_TTL_MS,
    });
    const claims = await service.verifyRegistrationToken(token);

    expect(claims.role).toBe('member');
    expect(claims.exp).toBeGreaterThan(claims.iat);
    expect(claims.exp - claims.iat).toBe(10 * 365 * 86_400);
  });

  it('rejects an access token as a registration token', async () => {
    const token = await service.signAccessToken(accessInput);

    await expect(service.verifyRegistrationToken(token)).rejects.toMatchObject({
      status: 400,
      code: 'REGISTRATION_TOKEN_INVALID',
    });
  });

  it('rejects a tampered token', async () => {
    const token = await service.signRegistrationToken({ tenantId, role: 'coach' });
    const tampered = `${token.slice(0, -2)}xx`;

    await expect(service.verifyRegistrationToken(tampered)).rejects.toMatchObject({
      status: 400,
      code: 'REGISTRATION_TOKEN_INVALID',
    });
  });

  it('rejects an expired token with a 400 registration code', async () => {
    const expired = createTokenService({ ...baseConfig });
    const token = await expired.signRegistrationToken({
      tenantId,
      role: 'coach',
      ttlMs: -60_000,
    });

    await expect(service.verifyRegistrationToken(token)).rejects.toMatchObject({
      status: 400,
      code: 'REGISTRATION_TOKEN_INVALID',
    });
  });
});

describe('hashToken', () => {
  it('produces a deterministic sha256 hex digest', () => {
    const token = 'raw-refresh-token';
    const first = hashToken(token);

    expect(first).toHaveLength(64);
    expect(first).toMatch(/^[0-9a-f]+$/);
    expect(hashToken(token)).toBe(first);
    expect(hashToken(`${token}-other`)).not.toBe(first);
  });
});
