import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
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
