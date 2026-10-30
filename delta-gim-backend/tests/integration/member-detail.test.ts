import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { FeePaymentModel } from '../../src/models/fee-payment.js';
import { MembershipModel } from '../../src/models/membership.js';
import { UserModel } from '../../src/models/user.js';
import { createSession, readHeaders, writeHeaders, type TestSession } from '../helpers/session.js';
import { futureDate, pastDate, TENANT_A, TENANT_B } from '../helpers/booking-fixtures.js';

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
  await Promise.all([
    UserModel.deleteMany({}),
    MembershipModel.deleteMany({}),
    FeePaymentModel.deleteMany({}),
  ]);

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
        membership: { status: 'active' },
        medical: { status: 'valid' },
      });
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

describe('POST /api/users/:id/membership/pay with a fee', () => {
  it('records a fee payment and returns it alongside the member', async () => {
    const response = await request(app)
      .post(`/api/users/${ALICE_A}/membership/pay`)
      .set(writeHeaders(receptionA))
      .send({ amount: 15000, note: 'Efectivo' });

    expect(response.status).toBe(200);
    expect(response.body.user.membership.status).toBe('active');
    expect(response.body.payment).toMatchObject({
      userId: ALICE_A,
      concept: 'cuota',
      amount: 15000,
      receivedBy: receptionA.actor.userId,
      note: 'Efectivo',
    });
    expect(response.body.payment.period).toMatch(/^\d{4}-\d{2}$/);
    expect(response.body.payment.period).toBe(
      (response.body.user.membership.dueDate as string).slice(0, 7),
    );
    expect(response.body.payment.paidAt).toEqual(expect.any(String));

    const stored = await FeePaymentModel.findOne({ userId: ALICE_A }).lean();
    expect(stored).toMatchObject({
      amount: 15000,
      period: response.body.payment.period,
      note: 'Efectivo',
    });
  });

  it('still extends the due date when no fee details are sent', async () => {
    const response = await request(app)
      .post(`/api/users/${ALICE_A}/membership/pay`)
      .set(writeHeaders(receptionA));

    expect(response.status).toBe(200);
    expect(response.body.user.membership.status).toBe('active');
    expect(response.body.payment).toBeUndefined();
    expect(await FeePaymentModel.countDocuments({ userId: ALICE_A })).toBe(0);
  });

  it('rejects a negative amount without touching the membership', async () => {
    const before = (await UserModel.findById(ALICE_A).lean())?.membershipDueDate as Date;

    const response = await request(app)
      .post(`/api/users/${ALICE_A}/membership/pay`)
      .set(writeHeaders(receptionA))
      .send({ amount: -1 });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(await FeePaymentModel.countDocuments({ userId: ALICE_A })).toBe(0);
    expect((await UserModel.findById(ALICE_A).lean())?.membershipDueDate).toEqual(before);
  });
});

describe('GET /api/users/:id/payments', () => {
  async function seedPayment(
    userId: string,
    amount: number,
    paidAt: Date,
    tenantId: string = TENANT_A,
  ): Promise<string> {
    const payment = await FeePaymentModel.create({
      tenantId: new Types.ObjectId(tenantId),
      userId: new Types.ObjectId(userId),
      amount,
      period: '2026-10',
      paidAt,
    });
    return String(payment._id);
  }

  it('returns the member payments newest first', async () => {
    const oldest = await seedPayment(ALICE_A, 1000, pastDate(72));
    const newest = await seedPayment(ALICE_A, 3000, pastDate(1));
    const middle = await seedPayment(ALICE_A, 2000, pastDate(24));
    await seedPayment(BOB_A, 9999, pastDate(1));

    const response = await request(app)
      .get(`/api/users/${ALICE_A}/payments`)
      .set(readHeaders(receptionA));

    expect(response.status).toBe(200);
    expect(response.body.payments.map((payment: { id: string }) => payment.id)).toEqual([
      newest,
      middle,
      oldest,
    ]);
    expect(response.body.payments[0]).toMatchObject({
      userId: ALICE_A,
      concept: 'cuota',
      amount: 3000,
      period: '2026-10',
      receivedBy: null,
      note: null,
    });
  });

  it('lets an admin read the history and forbids members and coaches', async () => {
    const admin = await request(app).get(`/api/users/${ALICE_A}/payments`).set(readHeaders(adminA));
    const member = await request(app)
      .get(`/api/users/${ALICE_A}/payments`)
      .set(readHeaders(memberA));
    const coach = await request(app).get(`/api/users/${ALICE_A}/payments`).set(readHeaders(coachA));

    expect(admin.status).toBe(200);
    expect(member.status).toBe(403);
    expect(member.body.error.code).toBe('FORBIDDEN');
    expect(coach.status).toBe(403);
  });

  it('hides another tenant member behind a 404', async () => {
    await seedPayment(ALICE_B, 5000, pastDate(1), TENANT_B);

    const response = await request(app)
      .get(`/api/users/${ALICE_B}/payments`)
      .set(readHeaders(receptionA));

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('USER_NOT_FOUND');
  });

  it('returns an empty list for a member without payments', async () => {
    const response = await request(app)
      .get(`/api/users/${ALICE_A}/payments`)
      .set(readHeaders(receptionA));

    expect(response.status).toBe(200);
    expect(response.body.payments).toEqual([]);
  });
});
