import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { createTokenService, hashToken, parseDuration } from '../../src/auth/tokens.js';
import { env } from '../../src/config/env.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { RegistrationInviteModel } from '../../src/models/registration-invite.js';
import { createSession, writeHeaders } from '../helpers/session.js';

const TENANT_A = '64b7f0c2f1a2b3c4d5e6f701';
const TENANT_B = '64b7f0c2f1a2b3c4d5e6f702';

const app = buildApp();

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
});

afterAll(async () => {
  await disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await RegistrationInviteModel.deleteMany({});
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

function memberSession(tenantId = TENANT_A) {
  return createSession({
    userId: new Types.ObjectId().toString(),
    email: 'member@example.com',
    name: 'Member',
    tenantId,
    roles: ['member'],
  });
}

function mintToken(session: Awaited<ReturnType<typeof adminSession>>, body: object) {
  return request(app).post('/registration-tokens').set(writeHeaders(session)).send(body);
}

describe('POST /registration-tokens', () => {
  it('mints a signed token for a role and exposes its expiry', async () => {
    const response = await mintToken(await adminSession(), { role: 'coach' });

    expect(response.status).toBe(201);
    expect(typeof response.body.token).toBe('string');
    expect(response.body.token.length).toBeGreaterThan(0);
    expect(response.body.role).toBe('coach');
    expect(new Date(response.body.expiresAt).getTime()).toBeGreaterThan(Date.now());
  });

  it('honours a requested lifetime', async () => {
    const response = await mintToken(await adminSession(), { role: 'member', expiresInDays: 3 });

    expect(response.status).toBe(201);
    const expiresInDays = (new Date(response.body.expiresAt).getTime() - Date.now()) / 86_400_000;
    expect(expiresInDays).toBeGreaterThan(2.9);
    expect(expiresInDays).toBeLessThanOrEqual(3);
  });

  it('mints a permanent member token with no expiry', async () => {
    const response = await mintToken(await adminSession(), { role: 'member', permanent: true });

    expect(response.status).toBe(201);
    expect(response.body.role).toBe('member');
    expect(response.body.expiresAt).toBeNull();

    const tokens = createTokenService({
      accessSecret: env.JWT_ACCESS_SECRET,
      refreshSecret: env.JWT_REFRESH_SECRET,
      accessTtlMs: parseDuration(env.ACCESS_TOKEN_TTL),
      refreshTtlMs: parseDuration(env.REFRESH_TOKEN_TTL),
    });
    const claims = await tokens.verifyRegistrationToken(response.body.token);
    expect(claims.role).toBe('member');
    expect(claims.tenantId).toBe(TENANT_A);
    expect(claims.exp).toBeGreaterThan(claims.iat);
  });

  it('rejects a permanent token for a staff role', async () => {
    const response = await mintToken(await adminSession(), { role: 'coach', permanent: true });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('keeps time-limited tokens time-limited when permanent is false', async () => {
    const response = await mintToken(await adminSession(), {
      role: 'coach',
      expiresInDays: 7,
      permanent: false,
    });

    expect(response.status).toBe(201);
    expect(typeof response.body.expiresAt).toBe('string');
  });

  it('rejects the elevated super_admin role', async () => {
    const response = await mintToken(await adminSession(), { role: 'super_admin' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects a lifetime outside the 1..30 day range', async () => {
    const tooShort = await mintToken(await adminSession(), { role: 'coach', expiresInDays: 0 });
    const tooLong = await mintToken(await adminSession(), { role: 'coach', expiresInDays: 31 });

    expect(tooShort.status).toBe(400);
    expect(tooLong.status).toBe(400);
  });

  it('forbids a member from minting a token', async () => {
    const member = await createSession({
      userId: new Types.ObjectId().toString(),
      email: 'member@example.com',
      name: 'Member',
      tenantId: TENANT_A,
      roles: ['member'],
    });

    const response = await mintToken(member, { role: 'coach' });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });
});

describe('GET /registration-tokens', () => {
  it('lists the tenant invites with role, expiry, uses and revocation state', async () => {
    const minted = await mintToken(await adminSession(), { role: 'coach', expiresInDays: 5 });
    const response = await request(app)
      .get('/registration-tokens')
      .set(writeHeaders(await adminSession()));

    expect(response.status).toBe(200);
    expect(response.body.invites).toHaveLength(1);
    expect(response.body.invites[0]).toMatchObject({
      role: 'coach',
      uses: 0,
      maxUses: null,
      revokedAt: null,
      active: true,
    });
    expect(typeof response.body.invites[0].id).toBe('string');
    expect(response.body.invites[0].expiresAt).toBe(minted.body.expiresAt);
  });

  it('marks a permanent invite as never expiring and still active', async () => {
    await mintToken(await adminSession(), { role: 'member', permanent: true });
    const response = await request(app)
      .get('/registration-tokens')
      .set(writeHeaders(await adminSession()));

    expect(response.status).toBe(200);
    expect(response.body.invites[0]).toMatchObject({ expiresAt: null, active: true });
  });

  it('is admin-only', async () => {
    const response = await request(app)
      .get('/registration-tokens')
      .set(writeHeaders(await memberSession()));

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('is tenant-scoped', async () => {
    await mintToken(await adminSession(TENANT_A), { role: 'coach' });
    await mintToken(await adminSession(TENANT_B), { role: 'reception' });

    const response = await request(app)
      .get('/registration-tokens')
      .set(writeHeaders(await adminSession(TENANT_A)));

    expect(response.status).toBe(200);
    expect(response.body.invites.map((invite: { role: string }) => invite.role)).toEqual(['coach']);
  });
});

describe('DELETE /registration-tokens/:id', () => {
  it('revokes an invite and keeps it visible as revoked', async () => {
    const minted = await mintToken(await adminSession(), { role: 'coach' });
    const stored = await RegistrationInviteModel.findOne({
      tokenHash: hashToken(minted.body.token),
    }).lean();

    const response = await request(app)
      .delete(`/registration-tokens/${String(stored?._id)}`)
      .set(writeHeaders(await adminSession()));
    const listed = await request(app)
      .get('/registration-tokens')
      .set(writeHeaders(await adminSession()));

    expect(response.status).toBe(204);
    expect(listed.body.invites[0]).toMatchObject({ active: false });
    expect(listed.body.invites[0].revokedAt).toBeTruthy();
  });

  it('is admin-only', async () => {
    const minted = await mintToken(await adminSession(), { role: 'coach' });
    const stored = await RegistrationInviteModel.findOne({
      tokenHash: hashToken(minted.body.token),
    }).lean();

    const response = await request(app)
      .delete(`/registration-tokens/${String(stored?._id)}`)
      .set(writeHeaders(await memberSession()));

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
    expect(
      await RegistrationInviteModel.countDocuments({ _id: stored?._id, revokedAt: null }),
    ).toBe(1);
  });

  it("cannot revoke another tenant's invite", async () => {
    const minted = await mintToken(await adminSession(TENANT_B), { role: 'coach' });
    const stored = await RegistrationInviteModel.findOne({
      tokenHash: hashToken(minted.body.token),
    }).lean();

    const response = await request(app)
      .delete(`/registration-tokens/${String(stored?._id)}`)
      .set(writeHeaders(await adminSession(TENANT_A)));

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('REGISTRATION_INVITE_NOT_FOUND');
  });
});
