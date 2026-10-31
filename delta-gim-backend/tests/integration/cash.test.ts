import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { FeePaymentModel } from '../../src/models/fee-payment.js';
import { UserModel } from '../../src/models/user.js';
import { createSession, readHeaders, type TestSession } from '../helpers/session.js';
import { TENANT_A, TENANT_B } from '../helpers/booking-fixtures.js';

const app = buildApp({ apiBasePath: '/api' });

const MEMBER_A = '64b7f0c2f1a2b3c4d5e6f901';
const MEMBER_B = '64b7f0c2f1a2b3c4d5e6f902';

let mongo: MongoMemoryServer;
let adminA: TestSession;
let receptionA: TestSession;
let memberA: TestSession;
let superAdminA: TestSession;
let adminB: TestSession;
let tenantlessAdmin: TestSession;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
  await UserModel.init();

  adminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f911',
    email: 'admin@tenant-a.test',
    name: 'Admin A',
    tenantId: TENANT_A,
    roles: ['admin'],
  });
  receptionA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f912',
    email: 'reception@tenant-a.test',
    name: 'Reception A',
    tenantId: TENANT_A,
    roles: ['reception'],
  });
  memberA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f913',
    email: 'member@tenant-a.test',
    name: 'Member A',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  superAdminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f914',
    email: 'root@tenant-a.test',
    name: 'Root A',
    tenantId: TENANT_A,
    roles: ['super_admin'],
  });
  adminB = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f915',
    email: 'admin@tenant-b.test',
    name: 'Admin B',
    tenantId: TENANT_B,
    roles: ['admin'],
  });
  tenantlessAdmin = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f916',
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
  await Promise.all([UserModel.deleteMany({}), FeePaymentModel.deleteMany({})]);

  await Promise.all([
    UserModel.create({
      _id: new Types.ObjectId(MEMBER_A),
      googleId: 'google-member-a',
      email: 'alice@tenant-a.test',
      emailVerified: true,
      name: 'Alice A',
      tenantId: new Types.ObjectId(TENANT_A),
      roles: ['member'],
      status: 'active',
    }),
    UserModel.create({
      _id: new Types.ObjectId(MEMBER_B),
      googleId: 'google-member-b',
      email: 'bob@tenant-b.test',
      emailVerified: true,
      name: 'Bob B',
      tenantId: new Types.ObjectId(TENANT_B),
      roles: ['member'],
      status: 'active',
    }),
  ]);
});

async function seedSale(
  userId: string,
  amount: number,
  paidAt: Date,
  tenantId: string = TENANT_A,
  options: { receivedBy?: string; note?: string } = {},
): Promise<string> {
  const payment = await FeePaymentModel.create({
    tenantId: new Types.ObjectId(tenantId),
    userId: new Types.ObjectId(userId),
    amount,
    period: paidAt.toISOString().slice(0, 7),
    paidAt,
    ...(options.receivedBy ? { receivedBy: new Types.ObjectId(options.receivedBy) } : {}),
    ...(options.note !== undefined ? { note: options.note } : {}),
  });
  return String(payment._id);
}

describe('GET /api/cash', () => {
  it('defaults to the current UTC month and totals its payments', async () => {
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

    const current = await seedSale(MEMBER_A, 12000, new Date());
    await seedSale(
      MEMBER_A,
      9000,
      new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15, 12)),
    );

    const response = await request(app).get('/api/cash').set(readHeaders(adminA));

    expect(response.status).toBe(200);
    expect(response.body.from).toBe(monthStart.toISOString());
    expect(response.body.to).toBe(nextMonth.toISOString());
    expect(response.body.sales.map((payment: { id: string }) => payment.id)).toEqual([current]);
    expect(response.body.totals).toEqual({ count: 1, amount: 12000 });
  });

  it('keeps the [from, to) window exact and sums the amounts', async () => {
    const from = new Date('2026-03-01T00:00:00.000Z');
    const to = new Date('2026-04-01T00:00:00.000Z');

    await seedSale(MEMBER_A, 1000, new Date('2026-02-28T23:59:59.000Z'));
    const atFrom = await seedSale(MEMBER_A, 2000, new Date('2026-03-01T00:00:00.000Z'));
    const inside = await seedSale(MEMBER_A, 3000, new Date('2026-03-15T12:00:00.000Z'));
    await seedSale(MEMBER_A, 4000, new Date('2026-04-01T00:00:00.000Z'));
    await seedSale(MEMBER_A, 5000, new Date('2026-04-02T00:00:00.000Z'));

    const response = await request(app)
      .get('/api/cash')
      .query({ from: from.toISOString(), to: to.toISOString() })
      .set(readHeaders(adminA));

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      from: from.toISOString(),
      to: to.toISOString(),
      totals: { count: 2, amount: 5000 },
    });
    expect(response.body.sales.map((payment: { id: string }) => payment.id)).toEqual([
      inside,
      atFrom,
    ]);
  });

  it('enriches each line with the member name and paid instant', async () => {
    const paidAt = new Date('2026-03-15T12:00:00.000Z');
    await seedSale(MEMBER_A, 15000, paidAt);

    const response = await request(app)
      .get('/api/cash')
      .query({ from: '2026-03-01T00:00:00.000Z', to: '2026-04-01T00:00:00.000Z' })
      .set(readHeaders(adminA));

    expect(response.body.sales[0]).toEqual({
      id: expect.any(String),
      userId: MEMBER_A,
      userName: 'Alice A',
      amount: 15000,
      period: '2026-03',
      paidAt: paidAt.toISOString(),
      receivedBy: null,
      note: null,
    });
  });

  it('lists only credit-package sales with their actor and note', async () => {
    const cashSale = await seedSale(
      MEMBER_A,
      12000,
      new Date('2026-03-05T12:00:00.000Z'),
      TENANT_A,
      {
        receivedBy: adminA.actor.userId,
        note: 'Pack 4',
      },
    );
    const cardSale = await seedSale(
      MEMBER_A,
      30000,
      new Date('2026-03-06T12:00:00.000Z'),
      TENANT_A,
      {
        note: 'Pack 10',
      },
    );
    await seedSale(MEMBER_B, 50000, new Date('2026-03-07T12:00:00.000Z'), TENANT_B, {
      note: 'Pack 20',
    });

    const response = await request(app)
      .get('/api/cash')
      .query({ from: '2026-03-01T00:00:00.000Z', to: '2026-04-01T00:00:00.000Z' })
      .set(readHeaders(adminA));

    expect(response.status).toBe(200);
    expect(response.body.sales.map((sale: { id: string }) => sale.id)).toEqual([
      cardSale,
      cashSale,
    ]);
    expect(response.body.sales[0]).toMatchObject({ amount: 30000, note: 'Pack 10' });
    expect(response.body.sales[1]).toMatchObject({
      amount: 12000,
      receivedBy: adminA.actor.userId,
      note: 'Pack 4',
    });
    expect(response.body.totals).toEqual({ count: 2, amount: 42000 });
    expect(response.body).not.toHaveProperty('byConcept');
    expect(JSON.stringify(response.body)).not.toContain('Bob B');
  });

  it('is admin-only and lets super_admin through', async () => {
    const reception = await request(app).get('/api/cash').set(readHeaders(receptionA));
    const member = await request(app).get('/api/cash').set(readHeaders(memberA));
    const superAdmin = await request(app).get('/api/cash').set(readHeaders(superAdminA));
    const tenantless = await request(app).get('/api/cash').set(readHeaders(tenantlessAdmin));

    expect(reception.status).toBe(403);
    expect(reception.body.error.code).toBe('FORBIDDEN');
    expect(member.status).toBe(403);
    expect(superAdmin.status).toBe(200);
    expect(tenantless.status).toBe(403);
    expect(tenantless.body.error.code).toBe('TENANT_REQUIRED');
  });

  it('never shows another tenant money', async () => {
    const tenantA = await seedSale(MEMBER_A, 1000, new Date('2026-03-10T12:00:00.000Z'));
    await seedSale(MEMBER_B, 7000, new Date('2026-03-11T12:00:00.000Z'), TENANT_B);

    const response = await request(app)
      .get('/api/cash')
      .query({ from: '2026-03-01T00:00:00.000Z', to: '2026-04-01T00:00:00.000Z' })
      .set(readHeaders(adminA));

    const otherTenant = await request(app)
      .get('/api/cash')
      .query({ from: '2026-03-01T00:00:00.000Z', to: '2026-04-01T00:00:00.000Z' })
      .set(readHeaders(adminB));

    expect(response.body.sales.map((payment: { id: string }) => payment.id)).toEqual([tenantA]);
    expect(response.body.totals).toEqual({ count: 1, amount: 1000 });
    expect(JSON.stringify(response.body)).not.toContain('Bob B');
    expect(otherTenant.body.totals).toEqual({ count: 1, amount: 7000 });
  });

  it('rejects an inverted window', async () => {
    const response = await request(app)
      .get('/api/cash')
      .query({ from: '2026-04-01T00:00:00.000Z', to: '2026-03-01T00:00:00.000Z' })
      .set(readHeaders(adminA));

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects a malformed instant at the edge', async () => {
    const response = await request(app)
      .get('/api/cash')
      .query({ from: '2026-03-01', to: '2026-04-01T00:00:00.000Z' })
      .set(readHeaders(adminA));

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});
