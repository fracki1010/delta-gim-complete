import { DateTime } from 'luxon';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import type { MembershipService } from '../../src/modules/memberships/membership.service.js';
import { createUserService } from '../../src/modules/users/users.service.js';
import { FeePaymentModel } from '../../src/models/fee-payment.js';
import { MembershipModel } from '../../src/models/membership.js';
import { UserModel } from '../../src/models/user.js';
import { futureDate, TENANT_A } from '../helpers/booking-fixtures.js';
import { createSession, readHeaders, writeHeaders, type TestSession } from '../helpers/session.js';

const app = buildApp({ apiBasePath: '/api' });

const MEMBER_A = '64b7f0c2f1a2b3c4d5e6fb01';
const MEMBER_A2 = '64b7f0c2f1a2b3c4d5e6fb02';

let mongo: MongoMemoryServer;
let receptionA: TestSession;
let adminA: TestSession;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
  await Promise.all([UserModel.init(), MembershipModel.init()]);

  receptionA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6fb11',
    email: 'reception@tenant-a.test',
    name: 'Reception A',
    tenantId: TENANT_A,
    roles: ['reception'],
  });
  adminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6fb12',
    email: 'admin@tenant-a.test',
    name: 'Admin A',
    tenantId: TENANT_A,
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
});

/** One month later, using the same UTC month arithmetic as the service. */
function plusMonth(date: Date): Date {
  return DateTime.fromJSDate(date, { zone: 'utc' }).plus({ months: 1 }).toJSDate();
}

interface SeedMemberOptions {
  dueDate?: Date | null;
  email?: string;
}

async function seedMember(
  userId: string,
  { dueDate = null, email = 'member@tenant-a.test' }: SeedMemberOptions = {},
): Promise<void> {
  await UserModel.create({
    _id: new Types.ObjectId(userId),
    googleId: `google-${userId}`,
    email,
    emailVerified: true,
    name: 'Member A',
    tenantId: new Types.ObjectId(TENANT_A),
    roles: ['member'],
    status: 'active',
    memberNumber: 1,
    membershipDueDate: dueDate,
  });
}

function pay(userId: string, body?: Record<string, unknown>) {
  const request_ = request(app)
    .post(`/api/users/${userId}/membership/pay`)
    .set(writeHeaders(receptionA));

  return body === undefined ? request_ : request_.send(body);
}

function membershipsOf(userId: string) {
  return MembershipModel.find({ userId: new Types.ObjectId(userId) })
    .sort({ startsAt: 1 })
    .lean();
}

describe('POST /api/users/:id/membership/pay grants the paid period', () => {
  it('creates a Mensual membership covering the window and the detail reports it active', async () => {
    await seedMember(MEMBER_A);

    const response = await pay(MEMBER_A, { amount: 15000, note: 'Efectivo' });

    expect(response.status).toBe(200);
    const dueDate = new Date(response.body.user.membership.dueDate as string);

    const [membership] = await membershipsOf(MEMBER_A);
    expect(membership).toMatchObject({
      plan: 'Mensual',
      status: 'active',
      note: 'Cuota',
      grantedBy: new Types.ObjectId(receptionA.actor.userId),
    });
    expect(membership?.startsAt.getTime()).toBeLessThanOrEqual(Date.now());
    expect(membership?.endsAt).toEqual(dueDate);
    expect(membership?.endsAt).toEqual(plusMonth(membership?.startsAt as Date));

    const detail = await request(app).get(`/api/users/${MEMBER_A}`).set(readHeaders(receptionA));
    expect(detail.status).toBe(200);
    expect(detail.body.user.accessPlan).toEqual({
      status: 'active',
      plan: 'Mensual',
      endsAt: dueDate.toISOString(),
    });
  });

  it('grants the next contiguous period when a due date already exists', async () => {
    const due = futureDate(10);
    await seedMember(MEMBER_A, { dueDate: due });

    const first = await pay(MEMBER_A, { amount: 15000 });
    expect(first.status).toBe(200);

    const second = await pay(MEMBER_A);
    expect(second.status).toBe(200);

    const memberships = await membershipsOf(MEMBER_A);
    expect(memberships).toHaveLength(2);
    expect(memberships[0]?.startsAt).toEqual(due);
    expect(memberships[0]?.endsAt).toEqual(plusMonth(due));
    expect(memberships[1]?.startsAt).toEqual(plusMonth(due));
    expect(memberships[1]?.endsAt).toEqual(plusMonth(plusMonth(due)));
  });

  it('does not duplicate an already-granted window', async () => {
    const due = futureDate(10);
    await seedMember(MEMBER_A, { dueDate: due });
    await MembershipModel.create({
      tenantId: new Types.ObjectId(TENANT_A),
      userId: new Types.ObjectId(MEMBER_A),
      plan: 'Mensual',
      status: 'active',
      startsAt: due,
      endsAt: plusMonth(due),
      note: 'Cuota',
    });

    const response = await pay(MEMBER_A, { amount: 15000 });

    expect(response.status).toBe(200);
    expect(await MembershipModel.countDocuments({ userId: new Types.ObjectId(MEMBER_A) })).toBe(1);
  });

  it('grants the period on a bare pay without a ledger row', async () => {
    await seedMember(MEMBER_A2);

    const response = await pay(MEMBER_A2);

    expect(response.status).toBe(200);
    expect(response.body.payment).toBeUndefined();
    expect(await FeePaymentModel.countDocuments({ userId: new Types.ObjectId(MEMBER_A2) })).toBe(0);

    const memberships = await membershipsOf(MEMBER_A2);
    expect(memberships).toHaveLength(1);
    expect(memberships[0]).toMatchObject({ plan: 'Mensual', note: 'Cuota' });
  });

  it('keeps the fee payment and cash register totals unchanged', async () => {
    await seedMember(MEMBER_A);

    const response = await pay(MEMBER_A, { amount: 15000, note: 'Efectivo' });
    expect(response.status).toBe(200);

    expect(await FeePaymentModel.countDocuments({ userId: new Types.ObjectId(MEMBER_A) })).toBe(1);

    const register = await request(app).get('/api/cash').set(readHeaders(adminA));
    expect(register.status).toBe(200);
    expect(register.body.totals).toEqual({ count: 1, amount: 15000 });
    expect(register.body.payments[0]).toMatchObject({
      userId: MEMBER_A,
      concept: 'cuota',
      amount: 15000,
    });
    expect(register.body.byConcept.credits).toEqual({ count: 0, amount: 0 });
  });

  it('does not fail the committed payment when the grant throws', async () => {
    await seedMember(MEMBER_A);

    const failingMembershipService: MembershipService = {
      findActive: async () => null,
      hasPeriod: async () => false,
      grant: async () => {
        throw new Error('membership ledger unavailable');
      },
      listForUser: async () => [],
      accessPlanFor: async () => ({ status: 'none', plan: null, endsAt: null }),
    };
    const service = createUserService({ membershipService: failingMembershipService });

    const result = await service.payMembership(TENANT_A, receptionA.actor.userId, MEMBER_A, {
      amount: 5000,
    });

    expect(result.user.id).toBe(MEMBER_A);
    expect(result.payment).toMatchObject({ userId: MEMBER_A, amount: 5000 });
    expect(await FeePaymentModel.countDocuments({ userId: new Types.ObjectId(MEMBER_A) })).toBe(1);
    expect((await UserModel.findById(MEMBER_A).lean())?.membershipDueDate).toBeInstanceOf(Date);
  });
});
