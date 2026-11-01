import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import type { GoogleIdentity, GoogleTokenVerifier } from '../../src/auth/google-token-verifier.js';
import { createTokenService, hashToken, parseDuration } from '../../src/auth/tokens.js';
import { allowedOrigins, env } from '../../src/config/env.js';
import { AppError } from '../../src/errors/app-error.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { InvitationModel } from '../../src/models/invitation.js';
import { RefreshTokenModel } from '../../src/models/refresh-token.js';
import { RegistrationInviteModel } from '../../src/models/registration-invite.js';
import { UserModel } from '../../src/models/user.js';
import { createSession, writeHeaders } from '../helpers/session.js';

const ORIGIN = allowedOrigins()[0] ?? 'http://localhost:5173';
const TENANT_A = '64b7f0c2f1a2b3c4d5e6f701';
const TENANT_B = '64b7f0c2f1a2b3c4d5e6f702';

const identities: Record<string, GoogleIdentity> = {
  'new-coach-token': {
    googleId: 'g-new-coach',
    email: 'new-coach@example.com',
    emailVerified: true,
    name: 'New Coach',
  },
  'pending-reception-token': {
    googleId: 'g-pending-reception',
    email: 'pending-reception@example.com',
    emailVerified: true,
    name: 'Pending Reception',
  },
  'active-coach-token': {
    googleId: 'g-active-coach',
    email: 'active-coach@example.com',
    emailVerified: true,
    name: 'Active Coach',
  },
  'tenant-a-member-token': {
    googleId: 'g-tenant-a',
    email: 'tenant-a@example.com',
    emailVerified: true,
    name: 'Tenant A',
  },
  'tenant-b-member-token': {
    googleId: 'g-tenant-b',
    email: 'tenant-b@example.com',
    emailVerified: true,
    name: 'Tenant B',
  },
};

/** Stubbed verifier: this suite never reaches Google. */
const verifier: GoogleTokenVerifier = {
  async verify(token) {
    const identity = identities[token];
    if (!identity) {
      throw new AppError(401, 'AUTH_INVALID', 'Invalid Google identity token');
    }
    return identity;
  },
};

const app = buildApp({ verifier });

const sameTokenService = createTokenService({
  accessSecret: env.JWT_ACCESS_SECRET,
  refreshSecret: env.JWT_REFRESH_SECRET,
  accessTtlMs: parseDuration(env.ACCESS_TOKEN_TTL),
  refreshTtlMs: parseDuration(env.REFRESH_TOKEN_TTL),
});

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
  await Promise.all([
    UserModel.init(),
    InvitationModel.init(),
    RefreshTokenModel.init(),
    RegistrationInviteModel.init(),
  ]);
});

afterAll(async () => {
  await disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([
    UserModel.deleteMany({}),
    InvitationModel.deleteMany({}),
    RefreshTokenModel.deleteMany({}),
    RegistrationInviteModel.deleteMany({}),
  ]);
});

function adminSession(tenantId = TENANT_A) {
  return createSession({
    userId: new Types.ObjectId().toString(),
    email: 'admin@example.com',
    name: 'Admin',
    tenantId,
    roles: ['admin'],
  });
}

function mintToken(session: Awaited<ReturnType<typeof adminSession>>, body: object) {
  return request(app).post('/registration-tokens').set(writeHeaders(session)).send(body);
}

function loginWithToken(credential: string, registrationToken?: string) {
  return request(app)
    .post('/auth/google')
    .set('Origin', ORIGIN)
    .send({ credential, ...(registrationToken ? { registrationToken } : {}) });
}

describe('POST /auth/google with a registration token', () => {
  it('provisions a brand-new identity with the token role and tenant', async () => {
    const minted = await mintToken(await adminSession(TENANT_A), { role: 'coach' });

    const response = await loginWithToken('new-coach-token', minted.body.token);

    expect(response.status).toBe(200);
    expect(response.body.user).toMatchObject({
      email: 'new-coach@example.com',
      roles: ['coach'],
      tenantId: TENANT_A,
      status: 'active',
    });

    const stored = await UserModel.findOne({ email: 'new-coach@example.com' }).lean();
    expect(stored).toMatchObject({ status: 'active', roles: ['coach'] });
    expect(stored?.tenantId?.toString()).toBe(TENANT_A);
  });

  it('activates an existing pending user with the token role and tenant', async () => {
    await UserModel.create({
      googleId: 'g-pending-reception',
      email: 'pending-reception@example.com',
      emailVerified: true,
      name: 'Pending Reception',
      status: 'pending',
      roles: [],
    });

    const minted = await mintToken(await adminSession(TENANT_B), { role: 'reception' });
    const response = await loginWithToken('pending-reception-token', minted.body.token);

    expect(response.status).toBe(200);
    expect(response.body.user).toMatchObject({
      roles: ['reception'],
      tenantId: TENANT_B,
      status: 'active',
    });
  });

  it('keeps the roles and tenant of an already active user', async () => {
    await UserModel.create({
      googleId: 'g-active-coach',
      email: 'active-coach@example.com',
      emailVerified: true,
      name: 'Active Coach',
      status: 'active',
      roles: ['coach'],
      tenantId: new Types.ObjectId(TENANT_A),
    });

    const minted = await mintToken(await adminSession(TENANT_B), { role: 'admin' });
    const response = await loginWithToken('active-coach-token', minted.body.token);

    expect(response.status).toBe(200);
    expect(response.body.user).toMatchObject({
      roles: ['coach'],
      tenantId: TENANT_A,
    });
  });

  it('rejects an expired token with 400 and provisions nothing', async () => {
    const expired = await sameTokenService.signRegistrationToken({
      tenantId: TENANT_A,
      role: 'coach',
      ttlMs: -60_000,
    });

    const response = await loginWithToken('new-coach-token', expired);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('REGISTRATION_TOKEN_INVALID');
    expect(await UserModel.countDocuments({ email: 'new-coach@example.com' })).toBe(0);
  });

  it('rejects a tampered token with 400', async () => {
    const minted = await mintToken(await adminSession(), { role: 'coach' });
    const tampered = `${minted.body.token.slice(0, -2)}xx`;

    const response = await loginWithToken('new-coach-token', tampered);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('REGISTRATION_TOKEN_INVALID');
  });
});

describe('registration token tenant isolation', () => {
  it('binds each new identity to the tenant of the admin who minted the token', async () => {
    const tokenA = await mintToken(await adminSession(TENANT_A), { role: 'member' });
    const tokenB = await mintToken(await adminSession(TENANT_B), { role: 'member' });

    const userA = await loginWithToken('tenant-a-member-token', tokenA.body.token);
    const userB = await loginWithToken('tenant-b-member-token', tokenB.body.token);

    expect(userA.status).toBe(200);
    expect(userB.status).toBe(200);
    expect(userA.body.user.tenantId).toBe(TENANT_A);
    expect(userB.body.user.tenantId).toBe(TENANT_B);
  });
});

describe('registration invite revocation and use limits', () => {
  it('counts one use per successful registration', async () => {
    const minted = await mintToken(await adminSession(TENANT_A), { role: 'member' });

    const response = await loginWithToken('tenant-a-member-token', minted.body.token);

    expect(response.status).toBe(200);
    const invite = await RegistrationInviteModel.findOne({
      tokenHash: hashToken(minted.body.token),
    }).lean();
    expect(invite?.uses).toBe(1);
    expect(invite?.revokedAt).toBeNull();
  });

  it('rejects a revoked invite and provisions nothing', async () => {
    const minted = await mintToken(await adminSession(TENANT_A), { role: 'coach' });
    await RegistrationInviteModel.updateOne(
      { tokenHash: hashToken(minted.body.token) },
      { $set: { revokedAt: new Date() } },
    );

    const response = await loginWithToken('new-coach-token', minted.body.token);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('REGISTRATION_TOKEN_INVALID');
    expect(await UserModel.countDocuments({ email: 'new-coach@example.com' })).toBe(0);
  });

  it('rejects an expired invite even when the JWT is still valid', async () => {
    const minted = await mintToken(await adminSession(TENANT_A), { role: 'coach' });
    await RegistrationInviteModel.updateOne(
      { tokenHash: hashToken(minted.body.token) },
      { $set: { expiresAt: new Date(Date.now() - 60_000) } },
    );

    const response = await loginWithToken('new-coach-token', minted.body.token);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('REGISTRATION_TOKEN_INVALID');
    expect(await UserModel.countDocuments({ email: 'new-coach@example.com' })).toBe(0);
  });

  it('stops registering once the invite reaches maxUses', async () => {
    const minted = await mintToken(await adminSession(TENANT_A), { role: 'member' });
    await RegistrationInviteModel.updateOne(
      { tokenHash: hashToken(minted.body.token) },
      { $set: { maxUses: 1 } },
    );

    const first = await loginWithToken('tenant-a-member-token', minted.body.token);
    const second = await loginWithToken('tenant-b-member-token', minted.body.token);

    expect(first.status).toBe(200);
    expect(second.status).toBe(400);
    expect(second.body.error.code).toBe('REGISTRATION_TOKEN_INVALID');
    expect(await UserModel.countDocuments({ email: 'tenant-b@example.com' })).toBe(0);

    const invite = await RegistrationInviteModel.findOne({
      tokenHash: hashToken(minted.body.token),
    }).lean();
    expect(invite?.uses).toBe(1);
  });

  it('does not consume a use when an already active user signs in', async () => {
    await UserModel.create({
      googleId: 'g-active-coach',
      email: 'active-coach@example.com',
      emailVerified: true,
      name: 'Active Coach',
      status: 'active',
      roles: ['coach'],
      tenantId: new Types.ObjectId(TENANT_A),
    });
    const minted = await mintToken(await adminSession(TENANT_A), { role: 'admin' });

    const response = await loginWithToken('active-coach-token', minted.body.token);

    expect(response.status).toBe(200);
    expect(response.body.user.roles).toEqual(['coach']);
    const invite = await RegistrationInviteModel.findOne({
      tokenHash: hashToken(minted.body.token),
    }).lean();
    expect(invite?.uses).toBe(0);
  });
});
