import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { UserModel } from '../../src/models/user.js';
import { createSession, readHeaders, type TestSession } from '../helpers/session.js';
import { TENANT_A, TENANT_B } from '../helpers/booking-fixtures.js';

const app = buildApp({ apiBasePath: '/api' });

const ALICE_A = '64b7f0c2f1a2b3c4d5e6f741';
const BOB_A = '64b7f0c2f1a2b3c4d5e6f742';
const CAROL_A = '64b7f0c2f1a2b3c4d5e6f743';
const ALICE_B = '64b7f0c2f1a2b3c4d5e6f744';

let mongo: MongoMemoryServer;
let receptionA: TestSession;
let adminA: TestSession;
let memberA: TestSession;
let tenantlessAdmin: TestSession;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
  await UserModel.init();

  receptionA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f751',
    email: 'reception@tenant-a.test',
    name: 'Reception A',
    tenantId: TENANT_A,
    roles: ['reception'],
  });
  adminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f752',
    email: 'admin@tenant-a.test',
    name: 'Admin A',
    tenantId: TENANT_A,
    roles: ['admin'],
  });
  memberA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f753',
    email: 'member@tenant-a.test',
    name: 'Member A',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  tenantlessAdmin = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f754',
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
      tenantId: new Types.ObjectId(TENANT_A),
      roles: ['member'],
      status: 'active',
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
      _id: new Types.ObjectId(CAROL_A),
      googleId: 'google-carol-a',
      email: 'carol@tenant-a.test',
      emailVerified: true,
      name: 'Carol Reception',
      tenantId: new Types.ObjectId(TENANT_A),
      roles: ['reception'],
      status: 'active',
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
  ]);
});

describe('GET /api/users', () => {
  it('is mounted under the API prefix and not at the server root', async () => {
    const prefixed = await request(app).get('/api/users').set(readHeaders(receptionA));
    const root = await request(app).get('/users').set(readHeaders(receptionA));

    expect(prefixed.status).toBe(200);
    expect(root.status).toBe(404);
    expect(root.body.error.code).toBe('NOT_FOUND');
  });

  it('lets reception search members by name or email within the tenant', async () => {
    const byName = await request(app)
      .get('/api/users?search=alice&roles=member')
      .set(readHeaders(receptionA));
    const byEmail = await request(app)
      .get('/api/users?search=ALICE%40TENANT-A&roles=member')
      .set(readHeaders(receptionA));

    expect(byName.status).toBe(200);
    expect(byName.body.users.map((user: { id: string }) => user.id)).toEqual([ALICE_A]);
    expect(byEmail.body.users.map((user: { id: string }) => user.id)).toEqual([ALICE_A]);
  });

  it('lets an admin list the current team with roles and status', async () => {
    const response = await request(app)
      .get('/api/users?roles=reception,coach,admin')
      .set(readHeaders(adminA));

    expect(response.status).toBe(200);
    expect(response.body.users.map((user: { id: string }) => user.id).sort()).toEqual(
      [BOB_A, CAROL_A].sort(),
    );
    expect(response.body.users[0]).toMatchObject({
      roles: expect.any(Array),
      status: 'active',
    });
  });

  it('forbids members and tenantless actors', async () => {
    const member = await request(app).get('/api/users').set(readHeaders(memberA));
    const tenantless = await request(app).get('/api/users').set(readHeaders(tenantlessAdmin));

    expect(member.status).toBe(403);
    expect(tenantless.status).toBe(403);
    expect(tenantless.body.error.code).toBe('TENANT_REQUIRED');
  });

  it('never returns users from another tenant', async () => {
    const response = await request(app)
      .get('/api/users?search=alice&roles=member')
      .set(readHeaders(receptionA));

    expect(response.body.users.map((user: { id: string }) => user.id)).toEqual([ALICE_A]);
    expect(JSON.stringify(response.body)).not.toContain('tenant-b.test');
  });

  it('exposes identity fields only', async () => {
    const response = await request(app)
      .get('/api/users?search=alice&roles=member')
      .set(readHeaders(receptionA));
    const user = response.body.users[0];

    expect(Object.keys(user).sort()).toEqual(['email', 'id', 'name', 'roles', 'status']);
    expect(user).not.toHaveProperty('googleId');
    expect(user).not.toHaveProperty('emailVerified');
  });

  it('bounds the page size and rejects out-of-range limits', async () => {
    const limited = await request(app).get('/api/users?limit=1').set(readHeaders(receptionA));
    const tooLarge = await request(app).get('/api/users?limit=51').set(readHeaders(receptionA));

    expect(limited.body.users).toHaveLength(1);
    expect(tooLarge.status).toBe(400);
    expect(tooLarge.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects unknown role filters', async () => {
    const response = await request(app)
      .get('/api/users?roles=wizard')
      .set(readHeaders(receptionA));

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});
