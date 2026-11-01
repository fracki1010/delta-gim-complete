import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { createTokenService, parseDuration } from '../../src/auth/tokens.js';
import { env } from '../../src/config/env.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { createSession, writeHeaders } from '../helpers/session.js';

const TENANT_A = '64b7f0c2f1a2b3c4d5e6f701';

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
