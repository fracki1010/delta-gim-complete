import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request, { type Response as SupertestResponse } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { MembershipModel } from '../../src/models/membership.js';
import { UserModel } from '../../src/models/user.js';
import { createSession, readHeaders, writeHeaders, type TestSession } from '../helpers/session.js';
import { futureDate, pastDate, TENANT_A, TENANT_B } from '../helpers/booking-fixtures.js';

const app = buildApp({ apiBasePath: '/api' });

const ALICE_A = '64b7f0c2f1a2b3c4d5e6f741';
const BOB_A = '64b7f0c2f1a2b3c4d5e6f742';
const CAROL_A = '64b7f0c2f1a2b3c4d5e6f743';
const ALICE_B = '64b7f0c2f1a2b3c4d5e6f744';
const SUPER_A = '64b7f0c2f1a2b3c4d5e6f745';

let mongo: MongoMemoryServer;
let receptionA: TestSession;
let adminA: TestSession;
let memberA: TestSession;
let superAdminA: TestSession;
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
  superAdminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f756',
    email: 'root@tenant-a.test',
    name: 'Root A',
    tenantId: TENANT_A,
    roles: ['super_admin'],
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
  await Promise.all([UserModel.deleteMany({}), MembershipModel.deleteMany({})]);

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
      memberNumber: 1,
      membershipDueDate: futureDate(30),
      membershipPaidAt: pastDate(1),
      medicalExpiresAt: futureDate(60),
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
      memberNumber: 2,
      membershipDueDate: pastDate(24),
      medicalExpiresAt: pastDate(24),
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

    expect(Object.keys(user).sort()).toEqual([
      'avatarUrl',
      'email',
      'id',
      'medical',
      'memberNumber',
      'membership',
      'name',
      'roles',
      'status',
    ]);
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
    const response = await request(app).get('/api/users?roles=wizard').set(readHeaders(receptionA));

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api/users pagination', () => {
  async function seedMembers(count: number): Promise<void> {
    await Promise.all(
      Array.from({ length: count }, (_, index) =>
        UserModel.create({
          googleId: `google-member-${index}`,
          email: `member${index}@tenant-a.test`,
          emailVerified: true,
          name: `Member ${String(index + 1).padStart(2, '0')}`,
          tenantId: new Types.ObjectId(TENANT_A),
          roles: ['member'],
          status: 'active',
        }),
      ),
    );
  }

  it('slices the filtered directory into pages and reports the total', async () => {
    await seedMembers(8); // Alice plus eight seeded members in tenant A.

    const first = await request(app)
      .get('/api/users?roles=member&limit=5&page=1')
      .set(readHeaders(receptionA));
    const second = await request(app)
      .get('/api/users?roles=member&limit=5&page=2')
      .set(readHeaders(receptionA));

    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ page: 1, limit: 5, total: 9 });
    expect(first.body.users).toHaveLength(5);
    expect(second.status).toBe(200);
    expect(second.body).toMatchObject({ page: 2, limit: 5, total: 9 });
    expect(second.body.users).toHaveLength(4);

    const ids = [...first.body.users, ...second.body.users].map((user: { id: string }) => user.id);
    expect(new Set(ids).size).toBe(9);
  });

  it('reports the filtered total for search and role queries', async () => {
    await seedMembers(8);

    const bySearch = await request(app)
      .get('/api/users?search=Member&limit=5&page=2')
      .set(readHeaders(receptionA));
    const byRole = await request(app)
      .get('/api/users?roles=coach&page=1')
      .set(readHeaders(receptionA));

    expect(bySearch.body).toMatchObject({ page: 2, limit: 5, total: 8 });
    expect(bySearch.body.users).toHaveLength(3);
    expect(byRole.body).toMatchObject({ page: 1, limit: 20, total: 1 });
    expect(byRole.body.users.map((user: { id: string }) => user.id)).toEqual([BOB_A]);
  });

  it('returns an empty page past the end while keeping the total', async () => {
    const response = await request(app)
      .get('/api/users?roles=member&limit=5&page=10')
      .set(readHeaders(receptionA));

    expect(response.status).toBe(200);
    expect(response.body.users).toEqual([]);
    expect(response.body).toMatchObject({ page: 10, limit: 5, total: 1 });
  });

  it('rejects a non-positive page', async () => {
    const zero = await request(app).get('/api/users?page=0').set(readHeaders(receptionA));
    const negative = await request(app).get('/api/users?page=-2').set(readHeaders(receptionA));

    for (const response of [zero, negative]) {
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }
  });
});

describe('member profile in the directory', () => {
  it('exposes an active membership and a valid medical certificate', async () => {
    const response = await request(app)
      .get('/api/users?search=alice&roles=member')
      .set(readHeaders(receptionA));
    const user = response.body.users[0];

    expect(user).toMatchObject({
      id: ALICE_A,
      memberNumber: 1,
      membership: { status: 'active', dueDate: expect.any(String), paidAt: expect.any(String) },
      medical: { status: 'valid', expiresAt: expect.any(String) },
    });
  });

  it('derives expired membership and medical states', async () => {
    const response = await request(app).get('/api/users?search=carol').set(readHeaders(receptionA));
    const user = response.body.users[0];

    expect(user).toMatchObject({
      id: CAROL_A,
      memberNumber: 2,
      membership: { status: 'expired' },
      medical: { status: 'expired' },
    });
  });

  it('reports none for users without a member profile', async () => {
    const response = await request(app).get('/api/users?search=bob').set(readHeaders(receptionA));
    const user = response.body.users[0];

    expect(user).toMatchObject({
      id: BOB_A,
      memberNumber: null,
      membership: { status: 'none', dueDate: null, paidAt: null },
      medical: { status: 'none', expiresAt: null },
    });
  });
});

describe('PATCH /api/users/:id', () => {
  async function patchUser(
    actor: TestSession,
    id: string,
    body: Record<string, unknown>,
  ): Promise<SupertestResponse> {
    return request(app).patch(`/api/users/${id}`).set(writeHeaders(actor)).send(body);
  }

  it('replaces the target roles and returns the updated summary', async () => {
    const response = await patchUser(adminA, BOB_A, { roles: ['coach', 'reception'] });

    expect(response.status).toBe(200);
    expect(response.body.user).toEqual({
      id: BOB_A,
      name: 'Bob Coach',
      email: 'bob@tenant-a.test',
      avatarUrl: null,
      roles: ['coach', 'reception'],
      status: 'active',
      memberNumber: null,
      membership: { status: 'none', dueDate: null, paidAt: null },
      medical: { status: 'none', expiresAt: null },
    });

    const stored = await UserModel.findById(BOB_A).lean();
    expect(stored?.roles).toEqual(['coach', 'reception']);
  });

  it('disables and re-enables an account', async () => {
    const disabled = await patchUser(adminA, BOB_A, { status: 'disabled' });

    expect(disabled.status).toBe(200);
    expect(disabled.body.user.status).toBe('disabled');
    expect((await UserModel.findById(BOB_A).lean())?.status).toBe('disabled');

    const enabled = await patchUser(adminA, BOB_A, { status: 'active' });

    expect(enabled.status).toBe(200);
    expect(enabled.body.user.status).toBe('active');
    expect((await UserModel.findById(BOB_A).lean())?.status).toBe('active');
  });

  it('lets a super_admin actor edit a tenant user', async () => {
    const response = await patchUser(superAdminA, BOB_A, { status: 'disabled' });

    expect(response.status).toBe(200);
    expect((await UserModel.findById(BOB_A).lean())?.status).toBe('disabled');
  });

  it('refuses to edit a user that holds super_admin', async () => {
    await UserModel.create({
      _id: new Types.ObjectId(SUPER_A),
      googleId: 'google-super-a',
      email: 'root@tenant-a.test',
      emailVerified: true,
      name: 'Root A',
      tenantId: new Types.ObjectId(TENANT_A),
      roles: ['super_admin'],
      status: 'active',
    });

    const response = await patchUser(adminA, SUPER_A, { status: 'disabled' });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('USER_PROTECTED');
    expect(response.body.error.message).toBe('No se puede editar a un superadministrador');
    expect((await UserModel.findById(SUPER_A).lean())?.status).toBe('active');
  });

  it('refuses to edit the actor itself', async () => {
    await UserModel.create({
      _id: new Types.ObjectId(adminA.actor.userId),
      googleId: 'google-admin-a',
      email: 'admin@tenant-a.test',
      emailVerified: true,
      name: 'Admin A',
      tenantId: new Types.ObjectId(TENANT_A),
      roles: ['admin'],
      status: 'active',
    });

    const response = await patchUser(adminA, adminA.actor.userId, { roles: ['member'] });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('SELF_EDIT_FORBIDDEN');
    expect((await UserModel.findById(adminA.actor.userId).lean())?.roles).toEqual(['admin']);
  });

  it('hides users from another tenant behind a 404', async () => {
    const response = await patchUser(adminA, ALICE_B, { status: 'disabled' });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('USER_NOT_FOUND');
    expect((await UserModel.findById(ALICE_B).lean())?.status).toBe('active');
  });

  it('refuses to grant super_admin through this endpoint', async () => {
    const response = await patchUser(adminA, BOB_A, { roles: ['super_admin'] });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect((await UserModel.findById(BOB_A).lean())?.roles).toEqual(['coach']);
  });

  it('rejects empty, invalid, or pending updates', async () => {
    const empty = await patchUser(adminA, BOB_A, {});
    const noRoles = await patchUser(adminA, BOB_A, { roles: [] });
    const duplicated = await patchUser(adminA, BOB_A, { roles: ['coach', 'coach'] });
    const pending = await patchUser(adminA, BOB_A, { status: 'pending' });
    const malformedId = await patchUser(adminA, 'not-an-object-id', { status: 'disabled' });

    for (const response of [empty, noRoles, duplicated, pending, malformedId]) {
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('forbids non-admin actors from editing users', async () => {
    const response = await patchUser(receptionA, BOB_A, { roles: ['member'] });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
    expect((await UserModel.findById(BOB_A).lean())?.roles).toEqual(['coach']);
  });
});

function addUtcMonths(date: Date, months: number): Date {
  // Clamp the day like Luxon's `plus({ months })` so month-end references
  // (for example Oct 31) resolve to the last valid day of the target month
  // instead of rolling into the next one.
  const copy = new Date(date);
  const day = copy.getUTCDate();
  copy.setUTCDate(1);
  copy.setUTCMonth(copy.getUTCMonth() + months);
  const daysInTargetMonth = new Date(
    Date.UTC(copy.getUTCFullYear(), copy.getUTCMonth() + 1, 0),
  ).getUTCDate();
  copy.setUTCDate(Math.min(day, daysInTargetMonth));
  return copy;
}

function expectDueWithinAMonth(dueDate: string | null, reference: Date): void {
  expect(dueDate).not.toBeNull();
  const actual = new Date(dueDate as string).getTime();
  const expected = addUtcMonths(reference, 1).getTime();

  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(5_000);
}

describe('POST /api/users/:id/membership/pay', () => {
  function payMembership(actor: TestSession, id: string): Promise<SupertestResponse> {
    return request(app).post(`/api/users/${id}/membership/pay`).set(writeHeaders(actor));
  }

  it('starts a one-month period when no fee is due', async () => {
    const before = new Date();
    const response = await payMembership(receptionA, BOB_A);

    expect(response.status).toBe(200);
    expect(response.body.user.membership).toMatchObject({
      status: 'active',
      paidAt: expect.any(String),
    });
    expectDueWithinAMonth(response.body.user.membership.dueDate, before);

    const stored = await UserModel.findById(BOB_A).lean();
    expect(stored?.membershipDueDate).toBeInstanceOf(Date);
    expect(stored?.membershipPaidAt).toBeInstanceOf(Date);
  });

  it('extends an active period by one month', async () => {
    const before = (await UserModel.findById(ALICE_A).lean())?.membershipDueDate as Date;

    const response = await payMembership(receptionA, ALICE_A);

    expect(response.status).toBe(200);
    expect(response.body.user.membership.status).toBe('active');
    expectDueWithinAMonth(response.body.user.membership.dueDate, before);
  });

  it('resets an expired period to one month from now', async () => {
    const before = new Date();

    const response = await payMembership(receptionA, CAROL_A);

    expect(response.status).toBe(200);
    expect(response.body.user.membership.status).toBe('active');
    expectDueWithinAMonth(response.body.user.membership.dueDate, before);
  });

  it('lets an admin record a payment but forbids members', async () => {
    const member = await payMembership(memberA, ALICE_A);
    const admin = await payMembership(adminA, ALICE_A);
    const superAdmin = await payMembership(superAdminA, ALICE_A);

    expect(member.status).toBe(403);
    expect(member.body.error.code).toBe('FORBIDDEN');
    expect(admin.status).toBe(200);
    expect(superAdmin.status).toBe(200);
  });

  it('hides members from another tenant behind a 404', async () => {
    const response = await payMembership(receptionA, ALICE_B);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('USER_NOT_FOUND');
  });
});

describe('PATCH /api/users/:id/medical', () => {
  function updateMedical(
    actor: TestSession,
    id: string,
    expiresAt: string | null,
  ): Promise<SupertestResponse> {
    return request(app)
      .patch(`/api/users/${id}/medical`)
      .set(writeHeaders(actor))
      .send({ expiresAt });
  }

  it('sets a valid certificate expiry', async () => {
    const expiresAt = futureDate(90).toISOString();

    const response = await updateMedical(receptionA, ALICE_A, expiresAt);

    expect(response.status).toBe(200);
    expect(response.body.user.medical).toEqual({ status: 'valid', expiresAt });
    expect((await UserModel.findById(ALICE_A).lean())?.medicalExpiresAt?.toISOString()).toBe(
      expiresAt,
    );
  });

  it('derives an expired certificate from a past date', async () => {
    const expiresAt = pastDate(24).toISOString();

    const response = await updateMedical(receptionA, CAROL_A, expiresAt);

    expect(response.status).toBe(200);
    expect(response.body.user.medical).toEqual({ status: 'expired', expiresAt });
  });

  it('clears the certificate with null', async () => {
    const response = await updateMedical(receptionA, ALICE_A, null);

    expect(response.status).toBe(200);
    expect(response.body.user.medical).toEqual({ status: 'none', expiresAt: null });
    expect((await UserModel.findById(ALICE_A).lean())?.medicalExpiresAt).toBeNull();
  });

  it('rejects an invalid date with a Spanish message', async () => {
    const response = await updateMedical(receptionA, ALICE_A, 'not-a-date');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(JSON.stringify(response.body)).toContain('debe ser una fecha válida');
  });

  it('lets an admin update and forbids members', async () => {
    const member = await updateMedical(memberA, ALICE_A, futureDate(30).toISOString());
    const admin = await updateMedical(adminA, ALICE_A, futureDate(30).toISOString());

    expect(member.status).toBe(403);
    expect(admin.status).toBe(200);
  });

  it('hides members from another tenant behind a 404', async () => {
    const response = await updateMedical(receptionA, ALICE_B, futureDate(30).toISOString());

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('USER_NOT_FOUND');
  });
});
