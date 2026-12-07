import { sealMedicalExpiry } from '../../src/lib/health-data.js';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { UserModel } from '../../src/models/user.js';
import { createSession, readHeaders, type TestSession } from '../helpers/session.js';
import { futureDate, TENANT_A, TENANT_B } from '../helpers/booking-fixtures.js';

const app = buildApp({ apiBasePath: '/api' });

const ALICE_A = '64b7f0c2f1a2b3c4d5e6f811';
const BOB_A = '64b7f0c2f1a2b3c4d5e6f812';
const ALICE_B = '64b7f0c2f1a2b3c4d5e6f813';
const AVATAR_ALICE = 'https://lh3.googleusercontent.com/a/alice-runner';

let mongo: MongoMemoryServer;
let receptionA: TestSession;
let coachA: TestSession;
let adminA: TestSession;
let memberA: TestSession;
let superAdminA: TestSession;
let tenantlessAdmin: TestSession;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
  await UserModel.init();

  receptionA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f821',
    email: 'reception@tenant-a.test',
    name: 'Reception A',
    tenantId: TENANT_A,
    roles: ['reception'],
  });
  coachA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f822',
    email: 'coach@tenant-a.test',
    name: 'Coach A',
    tenantId: TENANT_A,
    roles: ['coach'],
  });
  adminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f823',
    email: 'admin@tenant-a.test',
    name: 'Admin A',
    tenantId: TENANT_A,
    roles: ['admin'],
  });
  memberA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f824',
    email: 'member@tenant-a.test',
    name: 'Member A',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  superAdminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f825',
    email: 'root@tenant-a.test',
    name: 'Root A',
    tenantId: TENANT_A,
    roles: ['super_admin'],
  });
  tenantlessAdmin = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f826',
    email: 'admin@no-tenant.test',
    name: 'Tenantless Admin',
    tenantId: null,
    roles: ['admin'],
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
      avatarUrl: AVATAR_ALICE,
      tenantId: new Types.ObjectId(TENANT_A),
      roles: ['member'],
      status: 'active',
      memberNumber: 1,
      medicalExpiresAt: sealMedicalExpiry(futureDate(60)),
    }),
    UserModel.create({
      _id: new Types.ObjectId(BOB_A),
      googleId: 'google-bob-a',
      email: 'bob@tenant-a.test',
      emailVerified: true,
      name: 'Bob Coach',
      tenantId: new Types.ObjectId(TENANT_A),
      roles: ['coach'],
      status: 'active',
    }),
    UserModel.create({
      _id: new Types.ObjectId(ALICE_B),
      googleId: 'google-alice-b',
      email: 'alice@tenant-b.test',
      emailVerified: true,
      name: 'Alice Runner',
      avatarUrl: 'https://lh3.googleusercontent.com/a/alice-b',
      tenantId: new Types.ObjectId(TENANT_B),
      roles: ['member'],
      status: 'active',
    }),
  ]);
});

describe('member avatar in the directory summary', () => {
  it('returns the Google avatar URL for a member that has one', async () => {
    const response = await request(app)
      .get('/api/users?search=alice&roles=member')
      .set(readHeaders(receptionA));

    expect(response.status).toBe(200);
    expect(response.body.users[0]).toMatchObject({ id: ALICE_A, avatarUrl: AVATAR_ALICE });
  });

  it('returns null when the profile has no avatar', async () => {
    const response = await request(app).get('/api/users?search=bob').set(readHeaders(receptionA));

    expect(response.status).toBe(200);
    expect(response.body.users[0]).toMatchObject({ id: BOB_A, avatarUrl: null });
  });
});

describe('GET /api/users/:id', () => {
  it('returns the full member summary for reception, coach, and admin', async () => {
    for (const actor of [receptionA, coachA, adminA]) {
      const response = await request(app).get(`/api/users/${ALICE_A}`).set(readHeaders(actor));

      expect(response.status).toBe(200);
      expect(response.body.user).toMatchObject({
        id: ALICE_A,
        name: 'Alice Runner',
        email: 'alice@tenant-a.test',
        avatarUrl: AVATAR_ALICE,
        roles: ['member'],
        status: 'active',
        memberNumber: 1,
        medical: { status: 'valid' },
      });
      expect(response.body.user).not.toHaveProperty('membership');
      expect(response.body.user).not.toHaveProperty('accessPlan');
    }
  });

  it('lets a super_admin read a tenant member', async () => {
    const response = await request(app).get(`/api/users/${ALICE_A}`).set(readHeaders(superAdminA));

    expect(response.status).toBe(200);
    expect(response.body.user.id).toBe(ALICE_A);
  });

  it('hides another tenant member behind a 404', async () => {
    const response = await request(app).get(`/api/users/${ALICE_B}`).set(readHeaders(receptionA));

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('USER_NOT_FOUND');
  });

  it('returns 404 for an unknown member id', async () => {
    const response = await request(app)
      .get('/api/users/64b7f0c2f1a2b3c4d5e6f899')
      .set(readHeaders(receptionA));

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('USER_NOT_FOUND');
  });

  it('rejects a malformed id at the edge', async () => {
    const response = await request(app).get('/api/users/not-an-id').set(readHeaders(receptionA));

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('forbids members and tenantless actors', async () => {
    const member = await request(app).get(`/api/users/${ALICE_A}`).set(readHeaders(memberA));
    const tenantless = await request(app)
      .get(`/api/users/${ALICE_A}`)
      .set(readHeaders(tenantlessAdmin));

    expect(member.status).toBe(403);
    expect(member.body.error.code).toBe('FORBIDDEN');
    expect(tenantless.status).toBe(403);
    expect(tenantless.body.error.code).toBe('TENANT_REQUIRED');
  });
});
