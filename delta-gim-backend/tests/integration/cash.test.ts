import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { CashMovementModel, type CashMovementKind } from '../../src/models/cash-movement.js';
import { FeePaymentModel, type PaymentMethod } from '../../src/models/fee-payment.js';
import { UserModel } from '../../src/models/user.js';
import { createSession, readHeaders, writeHeaders, type TestSession } from '../helpers/session.js';
import { TENANT_A, TENANT_B } from '../helpers/booking-fixtures.js';

const app = buildApp({ apiBasePath: '/api' });

const MEMBER_A = '64b7f0c2f1a2b3c4d5e6f901';
const MEMBER_B = '64b7f0c2f1a2b3c4d5e6f902';

let mongo: MongoMemoryServer;
let adminA: TestSession;
let receptionA: TestSession;
let memberA: TestSession;
let coachA: TestSession;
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
  coachA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f917',
    email: 'coach@tenant-a.test',
    name: 'Coach A',
    tenantId: TENANT_A,
    roles: ['coach'],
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
  await Promise.all([
    UserModel.deleteMany({}),
    FeePaymentModel.deleteMany({}),
    CashMovementModel.deleteMany({}),
  ]);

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
  options: { receivedBy?: string; note?: string; method?: PaymentMethod } = {},
): Promise<string> {
  const payment = await FeePaymentModel.create({
    tenantId: new Types.ObjectId(tenantId),
    userId: new Types.ObjectId(userId),
    amount,
    period: paidAt.toISOString().slice(0, 7),
    paidAt,
    ...(options.method ? { method: options.method } : {}),
    ...(options.receivedBy ? { receivedBy: new Types.ObjectId(options.receivedBy) } : {}),
    ...(options.note !== undefined ? { note: options.note } : {}),
  });
  return String(payment._id);
}

async function seedMovement(
  kind: CashMovementKind,
  amount: number,
  concept: string,
  happenedAt: Date,
  tenantId: string = TENANT_A,
): Promise<string> {
  const movement = await CashMovementModel.create({
    tenantId: new Types.ObjectId(tenantId),
    kind,
    amount,
    concept,
    happenedAt,
  });
  return String(movement._id);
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
    expect(response.body.totals).toMatchObject({
      count: 1,
      amount: 12000,
      sales: 12000,
      income: 0,
      expense: 0,
      net: 12000,
      byMethod: { cash: 12000, card: 0, transfer: 0 },
    });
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
      totals: { count: 2, sales: 5000 },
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
      method: 'cash',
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
        method: 'card',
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
    expect(response.body.sales[0]).toMatchObject({
      amount: 30000,
      note: 'Pack 10',
      method: 'card',
    });
    expect(response.body.sales[1]).toMatchObject({
      amount: 12000,
      receivedBy: adminA.actor.userId,
      note: 'Pack 4',
      method: 'cash',
    });
    expect(response.body.totals).toMatchObject({
      count: 2,
      amount: 42000,
      sales: 42000,
      net: 42000,
      byMethod: { cash: 12000, card: 30000, transfer: 0 },
    });
    expect(response.body).not.toHaveProperty('byConcept');
    expect(JSON.stringify(response.body)).not.toContain('Bob B');
  });

  it('computes sales, income, expense, net and the method breakdown', async () => {
    await seedSale(MEMBER_A, 10000, new Date('2026-03-05T12:00:00.000Z'), TENANT_A, {
      method: 'cash',
    });
    await seedSale(MEMBER_A, 20000, new Date('2026-03-06T12:00:00.000Z'), TENANT_A, {
      method: 'card',
    });
    await seedSale(MEMBER_A, 5000, new Date('2026-03-07T12:00:00.000Z'), TENANT_A, {
      method: 'transfer',
    });
    const income = await seedMovement(
      'income',
      3000,
      'Clase suelta',
      new Date('2026-03-08T12:00:00.000Z'),
    );
    const expense = await seedMovement(
      'expense',
      2000,
      'Limpieza',
      new Date('2026-03-09T12:00:00.000Z'),
    );

    const response = await request(app)
      .get('/api/cash')
      .query({ from: '2026-03-01T00:00:00.000Z', to: '2026-04-01T00:00:00.000Z' })
      .set(readHeaders(adminA));

    expect(response.status).toBe(200);
    expect(response.body.totals).toEqual({
      count: 3,
      amount: 35000,
      sales: 35000,
      income: 3000,
      expense: 2000,
      net: 36000,
      byMethod: { cash: 10000, card: 20000, transfer: 5000 },
    });
    expect(response.body.movements.map((movement: { id: string }) => movement.id)).toEqual([
      expense,
      income,
    ]);
  });

  it('filters the manual movements by the same [from, to) window', async () => {
    const inside = await seedMovement(
      'income',
      1000,
      'Dentro',
      new Date('2026-03-15T12:00:00.000Z'),
    );
    await seedMovement('expense', 2000, 'Antes', new Date('2026-02-28T23:59:59.000Z'));
    await seedMovement('expense', 3000, 'Después', new Date('2026-04-01T00:00:00.000Z'));

    const response = await request(app)
      .get('/api/cash')
      .query({ from: '2026-03-01T00:00:00.000Z', to: '2026-04-01T00:00:00.000Z' })
      .set(readHeaders(adminA));

    expect(response.body.movements.map((movement: { id: string }) => movement.id)).toEqual([
      inside,
    ]);
    expect(response.body.totals).toMatchObject({ income: 1000, expense: 0, net: 1000 });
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
    await seedMovement('income', 500, 'Caja B', new Date('2026-03-11T12:00:00.000Z'), TENANT_B);

    const response = await request(app)
      .get('/api/cash')
      .query({ from: '2026-03-01T00:00:00.000Z', to: '2026-04-01T00:00:00.000Z' })
      .set(readHeaders(adminA));

    const otherTenant = await request(app)
      .get('/api/cash')
      .query({ from: '2026-03-01T00:00:00.000Z', to: '2026-04-01T00:00:00.000Z' })
      .set(readHeaders(adminB));

    expect(response.body.sales.map((payment: { id: string }) => payment.id)).toEqual([tenantA]);
    expect(response.body.movements).toEqual([]);
    expect(response.body.totals).toMatchObject({ count: 1, sales: 1000, income: 0 });
    expect(JSON.stringify(response.body)).not.toContain('Bob B');
    expect(JSON.stringify(response.body)).not.toContain('Caja B');
    expect(otherTenant.body.totals).toMatchObject({ count: 1, sales: 7000, income: 500 });
  });

  it('rejects an inverted window', async () => {
    const response = await request(app)
      .get('/api/cash')
      .query({ from: '2026-04-01T00:00:00.000Z', to: '2026-03-01T00:00:00.000Z' })
      .set(readHeaders(adminA));

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects a window wider than 366 days', async () => {
    const response = await request(app)
      .get('/api/cash')
      .query({ from: '2025-01-01T00:00:00.000Z', to: '2026-06-01T00:00:00.000Z' })
      .set(readHeaders(adminA));

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('RANGE_TOO_LARGE');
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

describe('POST /api/cash/movements', () => {
  it('creates a manual movement and folds it into the register', async () => {
    const response = await request(app)
      .post('/api/cash/movements')
      .set(writeHeaders(adminA))
      .send({ kind: 'expense', amount: 1500, concept: 'Limpieza', note: 'Insumos' });

    expect(response.status).toBe(201);
    expect(response.body.movement).toMatchObject({
      kind: 'expense',
      amount: 1500,
      concept: 'Limpieza',
      note: 'Insumos',
      createdBy: adminA.actor.userId,
    });
    expect(response.body.movement.happenedAt).toEqual(expect.any(String));

    const register = await request(app).get('/api/cash').set(readHeaders(adminA));

    expect(register.body.movements.map((movement: { id: string }) => movement.id)).toEqual([
      response.body.movement.id,
    ]);
    expect(register.body.totals).toMatchObject({ expense: 1500, income: 0, net: -1500 });
  });

  it('accepts an explicit happenedAt and defaults the note to null', async () => {
    const happenedAt = '2026-03-15T12:00:00.000Z';

    const response = await request(app)
      .post('/api/cash/movements')
      .set(writeHeaders(adminA))
      .send({ kind: 'income', amount: 2500, concept: 'Venta de agua', happenedAt });

    expect(response.status).toBe(201);
    expect(response.body.movement).toMatchObject({
      kind: 'income',
      amount: 2500,
      concept: 'Venta de agua',
      note: null,
      happenedAt,
    });
  });

  it('rejects an invalid body with validation errors', async () => {
    const negative = await request(app)
      .post('/api/cash/movements')
      .set(writeHeaders(adminA))
      .send({ kind: 'expense', amount: -1, concept: 'Limpieza' });
    const missingConcept = await request(app)
      .post('/api/cash/movements')
      .set(writeHeaders(adminA))
      .send({ kind: 'income', amount: 100, concept: '' });
    const longConcept = await request(app)
      .post('/api/cash/movements')
      .set(writeHeaders(adminA))
      .send({ kind: 'income', amount: 100, concept: 'x'.repeat(61) });

    expect(negative.status).toBe(400);
    expect(negative.body.error.code).toBe('VALIDATION_ERROR');
    expect(missingConcept.status).toBe(400);
    expect(longConcept.status).toBe(400);
  });

  it('forbids members, coaches and reception from writing', async () => {
    const body = { kind: 'income', amount: 100, concept: 'Propina' };

    for (const session of [memberA, coachA, receptionA]) {
      const response = await request(app)
        .post('/api/cash/movements')
        .set(writeHeaders(session))
        .send(body);
      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe('FORBIDDEN');
    }
  });

  it('lets super_admin write', async () => {
    const response = await request(app)
      .post('/api/cash/movements')
      .set(writeHeaders(superAdminA))
      .send({ kind: 'income', amount: 100, concept: 'Propina' });

    expect(response.status).toBe(201);
  });
});

describe('DELETE /api/cash/movements/:id', () => {
  it('deletes a manual movement and refreshes the totals', async () => {
    const id = await seedMovement('income', 4000, 'Ajuste', new Date('2026-03-15T12:00:00.000Z'));

    const response = await request(app)
      .delete(`/api/cash/movements/${id}`)
      .set(writeHeaders(adminA));

    expect(response.status).toBe(204);
    expect(await CashMovementModel.countDocuments({})).toBe(0);

    const register = await request(app)
      .get('/api/cash')
      .query({ from: '2026-03-01T00:00:00.000Z', to: '2026-04-01T00:00:00.000Z' })
      .set(readHeaders(adminA));
    expect(register.body.movements).toEqual([]);
    expect(register.body.totals).toMatchObject({ income: 0, net: 0 });
  });

  it('answers 404 for a missing movement', async () => {
    const response = await request(app)
      .delete(`/api/cash/movements/${new Types.ObjectId().toString()}`)
      .set(writeHeaders(adminA));

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('MOVEMENT_NOT_FOUND');
  });

  it('never deletes another tenant movement', async () => {
    const foreign = await seedMovement(
      'income',
      900,
      'Caja B',
      new Date('2026-03-15T12:00:00.000Z'),
      TENANT_B,
    );

    const response = await request(app)
      .delete(`/api/cash/movements/${foreign}`)
      .set(writeHeaders(adminA));

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('MOVEMENT_NOT_FOUND');
    expect(await CashMovementModel.countDocuments({})).toBe(1);
  });

  it('forbids members, coaches and reception from deleting', async () => {
    const id = await seedMovement('income', 1000, 'Ajuste', new Date('2026-03-15T12:00:00.000Z'));

    for (const session of [memberA, coachA, receptionA]) {
      const response = await request(app)
        .delete(`/api/cash/movements/${id}`)
        .set(writeHeaders(session));
      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe('FORBIDDEN');
    }
  });
});
