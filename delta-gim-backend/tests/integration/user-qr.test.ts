import { sealMedicalExpiry } from '../../src/lib/health-data.js';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request, { type Test } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { UserModel } from '../../src/models/user.js';
import { createSession, readHeaders, writeHeaders, type TestSession } from '../helpers/session.js';
import { futureDate, TENANT_A, TENANT_B } from '../helpers/booking-fixtures.js';

const app = buildApp({ apiBasePath: '/api' });

const ALICE_A = '64b7f0c2f1a2b3c4d5e6f801';
const ALICE_B = '64b7f0c2f1a2b3c4d5e6f802';
const RECEPTION_A = '64b7f0c2f1a2b3c4d5e6f811';
const SUPER_A = '64b7f0c2f1a2b3c4d5e6f812';

let mongo: MongoMemoryServer;
let memberA: TestSession;
let memberB: TestSession;
let receptionA: TestSession;
let superAdminA: TestSession;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
  await UserModel.init();

  memberA = await createSession({
    userId: ALICE_A,
    email: 'alice@tenant-a.test',
    name: 'Alice Runner',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  memberB = await createSession({
    userId: ALICE_B,
    email: 'alice@tenant-b.test',
    name: 'Alice Runner',
    tenantId: TENANT_B,
    roles: ['member'],
  });
  receptionA = await createSession({
    userId: RECEPTION_A,
    email: 'reception@tenant-a.test',
    name: 'Reception A',
    tenantId: TENANT_A,
    roles: ['reception'],
  });
  superAdminA = await createSession({
    userId: SUPER_A,
    email: 'root@tenant-a.test',
    name: 'Root A',
    tenantId: TENANT_A,
    roles: ['super_admin'],
  });
});

afterAll(async () => {
  await disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await UserModel.deleteMany({});

  await Promise.all([
    UserModel.create({
      _id: new Types.ObjectId(ALICE_A),
      googleId: 'google-alice-a',
      email: 'alice@tenant-a.test',
      emailVerified: true,
      name: 'Alice Runner',
      tenantId: new Types.ObjectId(TENANT_A),
      roles: ['member'],
      status: 'active',
      memberNumber: 7,
      medicalExpiresAt: sealMedicalExpiry(futureDate(60)),
    }),
    UserModel.create({
      _id: new Types.ObjectId(ALICE_B),
      googleId: 'google-alice-b',
      email: 'alice@tenant-b.test',
      emailVerified: true,
      name: 'Alice Runner',
      tenantId: new Types.ObjectId(TENANT_B),
      roles: ['member'],
      status: 'active',
    }),
    UserModel.create({
      _id: new Types.ObjectId(RECEPTION_A),
      googleId: 'google-reception-a',
      email: 'reception@tenant-a.test',
      emailVerified: true,
      name: 'Reception A',
      tenantId: new Types.ObjectId(TENANT_A),
      roles: ['reception'],
      status: 'active',
    }),
    UserModel.create({
      _id: new Types.ObjectId(SUPER_A),
      googleId: 'google-super-a',
      email: 'root@tenant-a.test',
      emailVerified: true,
      name: 'Root A',
      tenantId: new Types.ObjectId(TENANT_A),
      roles: ['super_admin'],
      status: 'active',
    }),
  ]);
});

function getMyQr(actor: TestSession): Test {
  return request(app).get('/api/users/me/qr').set(readHeaders(actor));
}

function rotateMyQr(actor: TestSession): Test {
  return request(app).post('/api/users/me/qr/rotate').set(writeHeaders(actor));
}

describe('GET /api/users/me/qr', () => {
  it('generates a token lazily and reuses it across calls', async () => {
    const first = await getMyQr(memberA);
    const second = await getMyQr(memberA);

    expect(first.status).toBe(200);
    expect(first.body.qr.token).toMatch(/^[0-9a-f]{48}$/);
    expect(second.body.qr.token).toBe(first.body.qr.token);

    const stored = await UserModel.findById(ALICE_A).lean();
    expect(stored?.qrToken).toBe(first.body.qr.token);
  });

  it('lets any role read its own token', async () => {
    const reception = await getMyQr(receptionA);
    const superAdmin = await getMyQr(superAdminA);

    expect(reception.status).toBe(200);
    expect(reception.body.qr.token).toMatch(/^[0-9a-f]{48}$/);
    expect(superAdmin.status).toBe(200);
    expect(superAdmin.body.qr.token).toMatch(/^[0-9a-f]{48}$/);
  });

  it('requires authentication', async () => {
    const response = await request(app).get('/api/users/me/qr');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('AUTH_REQUIRED');
  });
});

describe('POST /api/users/me/qr/rotate', () => {
  it('replaces the existing token with a fresh one', async () => {
    const initial = await getMyQr(memberA);

    const rotated = await rotateMyQr(memberA);

    expect(rotated.status).toBe(200);
    expect(rotated.body.qr.token).toMatch(/^[0-9a-f]{48}$/);
    expect(rotated.body.qr.token).not.toBe(initial.body.qr.token);

    const stored = await UserModel.findById(ALICE_A).lean();
    expect(stored?.qrToken).toBe(rotated.body.qr.token);

    const reread = await getMyQr(memberA);
    expect(reread.body.qr.token).toBe(rotated.body.qr.token);
  });

  it('rotates a token that was never generated before', async () => {
    const response = await rotateMyQr(memberA);

    expect(response.status).toBe(200);
    expect(response.body.qr.token).toMatch(/^[0-9a-f]{48}$/);
    expect((await UserModel.findById(ALICE_A).lean())?.qrToken).toBe(response.body.qr.token);
  });
});

describe('GET /api/users/by-qr/:token', () => {
  it('resolves a scanned token to the member summary', async () => {
    const own = await getMyQr(memberA);

    const response = await request(app)
      .get(`/api/users/by-qr/${own.body.qr.token}`)
      .set(readHeaders(receptionA));

    expect(response.status).toBe(200);
    expect(response.body.user).toMatchObject({
      id: ALICE_A,
      name: 'Alice Runner',
      email: 'alice@tenant-a.test',
      memberNumber: 7,
      medical: { status: 'valid' },
    });
    expect(response.body.user).not.toHaveProperty('membership');
    expect(response.body.user).not.toHaveProperty('qrToken');
  });

  it('lets a super_admin resolve across roles', async () => {
    const own = await getMyQr(memberA);

    const response = await request(app)
      .get(`/api/users/by-qr/${own.body.qr.token}`)
      .set(readHeaders(superAdminA));

    expect(response.status).toBe(200);
    expect(response.body.user.id).toBe(ALICE_A);
  });

  it('forbids members from resolving tokens', async () => {
    const own = await getMyQr(memberA);

    const response = await request(app)
      .get(`/api/users/by-qr/${own.body.qr.token}`)
      .set(readHeaders(memberA));

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('hides a token owned by another tenant behind a 404', async () => {
    const foreign = await getMyQr(memberB);

    const response = await request(app)
      .get(`/api/users/by-qr/${foreign.body.qr.token}`)
      .set(readHeaders(receptionA));

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('USER_NOT_FOUND');
  });

  it('returns 404 for an unknown but well-formed token', async () => {
    const response = await request(app)
      .get(`/api/users/by-qr/${'a'.repeat(48)}`)
      .set(readHeaders(receptionA));

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('USER_NOT_FOUND');
  });

  it('rejects a malformed token with a validation error', async () => {
    const response = await request(app)
      .get('/api/users/by-qr/not-a-token')
      .set(readHeaders(receptionA));

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});
