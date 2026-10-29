import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { MembershipModel } from '../../src/models/membership.js';
import { UserModel } from '../../src/models/user.js';
import { createSession, readHeaders, writeHeaders, type TestSession } from '../helpers/session.js';
import {
  clearBookingData,
  futureDate,
  pastDate,
  seedMembership,
  seedUser,
  TENANT_A,
  TENANT_B,
} from '../helpers/booking-fixtures.js';

const app = buildApp({ apiBasePath: '/api' });

let mongo: MongoMemoryServer;
let receptionA: TestSession;
let adminA: TestSession;
let coachA: TestSession;
let memberA1: TestSession;
let memberA2: TestSession;
let memberB: TestSession;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
  await Promise.all([MembershipModel.init(), UserModel.init()]);

  receptionA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f911',
    email: 'reception@tenant-a.test',
    name: 'Reception A',
    tenantId: TENANT_A,
    roles: ['reception'],
  });
  adminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f912',
    email: 'admin@tenant-a.test',
    name: 'Admin A',
    tenantId: TENANT_A,
    roles: ['admin'],
  });
  coachA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f913',
    email: 'coach@tenant-a.test',
    name: 'Coach A',
    tenantId: TENANT_A,
    roles: ['coach'],
  });
  memberA1 = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f921',
    email: 'member1@tenant-a.test',
    name: 'Member One',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  memberA2 = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f922',
    email: 'member2@tenant-a.test',
    name: 'Member Two',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  memberB = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f931',
    email: 'member@tenant-b.test',
    name: 'Member B',
    tenantId: TENANT_B,
    roles: ['member'],
  });
});

afterAll(async () => {
  await disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await clearBookingData();
  await Promise.all([
    seedUser(memberA1.actor.userId, {
      tenantId: TENANT_A,
      name: 'Member One',
      email: 'member1@tenant-a.test',
    }),
    seedUser(memberA2.actor.userId, {
      tenantId: TENANT_A,
      name: 'Member Two',
      email: 'member2@tenant-a.test',
    }),
    seedUser(memberB.actor.userId, {
      tenantId: TENANT_B,
      name: 'Member B',
      email: 'member@tenant-b.test',
    }),
  ]);
});

function grantRequest(session: TestSession, body: Record<string, unknown>) {
  return request(app).post('/api/memberships').set(writeHeaders(session)).send(body);
}

function listForUser(session: TestSession, userId: string) {
  return request(app).get(`/api/users/${userId}/memberships`).set(readHeaders(session));
}

function listMine(session: TestSession) {
  return request(app).get('/api/memberships/me').set(readHeaders(session));
}

function detail(session: TestSession, userId: string) {
  return request(app).get(`/api/users/${userId}`).set(readHeaders(session));
}

describe('POST /api/memberships', () => {
  it('lets reception grant a monthly plan scoped to the token tenant', async () => {
    const response = await grantRequest(receptionA, {
      userId: memberA1.actor.userId,
      endsAt: futureDate(30).toISOString(),
    });

    expect(response.status).toBe(201);
    expect(response.body.membership).toMatchObject({
      tenantId: TENANT_A,
      userId: memberA1.actor.userId,
      plan: 'monthly',
      status: 'active',
      grantedBy: receptionA.actor.userId,
      note: null,
      active: true,
    });
    expect(response.body.membership.startsAt).toEqual(expect.any(String));
    expect(response.body.membership.endsAt).toEqual(expect.any(String));
  });

  it('lets an admin grant a custom plan with an explicit start and note', async () => {
    const startsAt = pastDate(24);
    const endsAt = futureDate(60);

    const response = await grantRequest(adminA, {
      userId: memberA1.actor.userId,
      plan: 'annual',
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      note: 'Promo de verano',
    });

    expect(response.status).toBe(201);
    expect(response.body.membership).toMatchObject({
      plan: 'annual',
      note: 'Promo de verano',
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
    });
  });

  it('forbids members and coaches from granting', async () => {
    const member = await grantRequest(memberA1, {
      userId: memberA2.actor.userId,
      endsAt: futureDate(30).toISOString(),
    });
    const coach = await grantRequest(coachA, {
      userId: memberA2.actor.userId,
      endsAt: futureDate(30).toISOString(),
    });

    expect(member.status).toBe(403);
    expect(member.body.error.code).toBe('FORBIDDEN');
    expect(coach.status).toBe(403);
  });

  it('does not grant to a member of another tenant', async () => {
    const response = await grantRequest(receptionA, {
      userId: memberB.actor.userId,
      endsAt: futureDate(30).toISOString(),
    });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('MEMBER_NOT_FOUND');
  });

  it('rejects an invalid period and a missing end date', async () => {
    const pastEnd = await grantRequest(receptionA, {
      userId: memberA1.actor.userId,
      endsAt: pastDate().toISOString(),
    });
    const reversed = await grantRequest(receptionA, {
      userId: memberA1.actor.userId,
      startsAt: futureDate(10).toISOString(),
      endsAt: futureDate(5).toISOString(),
    });
    const missing = await grantRequest(receptionA, { userId: memberA1.actor.userId });

    expect(pastEnd.status).toBe(400);
    expect(pastEnd.body.error.code).toBe('MEMBERSHIP_PERIOD_INVALID');
    expect(reversed.status).toBe(400);
    expect(reversed.body.error.code).toBe('VALIDATION_ERROR');
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api/users/:id/memberships', () => {
  it('returns the plan history newest first for reception, coach, and admin', async () => {
    const older = await seedMembership(TENANT_A, memberA1.actor.userId, {
      startsAt: pastDate(90),
      endsAt: pastDate(60),
    });
    const newer = await seedMembership(TENANT_A, memberA1.actor.userId, {
      startsAt: pastDate(1),
      endsAt: futureDate(30),
    });

    for (const actor of [receptionA, coachA, adminA]) {
      const response = await listForUser(actor, memberA1.actor.userId);

      expect(response.status).toBe(200);
      expect(response.body.memberships.map((membership: { id: string }) => membership.id)).toEqual([
        newer,
        older,
      ]);
    }
  });

  it('forbids members and hides another tenant member', async () => {
    const member = await listForUser(memberA1, memberA2.actor.userId);
    const foreign = await listForUser(receptionA, memberB.actor.userId);

    expect(member.status).toBe(403);
    expect(foreign.status).toBe(404);
    expect(foreign.body.error.code).toBe('MEMBER_NOT_FOUND');
  });

  it('returns an empty history for a member without plans', async () => {
    const response = await listForUser(receptionA, memberA1.actor.userId);

    expect(response.status).toBe(200);
    expect(response.body.memberships).toEqual([]);
  });
});

describe('GET /api/memberships/me', () => {
  it('returns the member history and the active plan', async () => {
    await seedMembership(TENANT_A, memberA1.actor.userId, {
      startsAt: pastDate(90),
      endsAt: pastDate(60),
    });
    const activeId = await seedMembership(TENANT_A, memberA1.actor.userId, {
      startsAt: pastDate(1),
      endsAt: futureDate(30),
    });

    const response = await listMine(memberA1);

    expect(response.status).toBe(200);
    expect(response.body.memberships).toHaveLength(2);
    expect(response.body.active).toMatchObject({
      id: activeId,
      userId: memberA1.actor.userId,
      status: 'active',
      active: true,
    });
  });

  it('returns an empty list and no active plan when the member has none', async () => {
    const response = await listMine(memberA1);

    expect(response.status).toBe(200);
    expect(response.body.memberships).toEqual([]);
    expect(response.body.active).toBeNull();
  });

  it('never leaks plans from another tenant', async () => {
    await seedMembership(TENANT_B, memberA1.actor.userId, { endsAt: futureDate(30) });

    const response = await listMine(memberA1);

    expect(response.status).toBe(200);
    expect(response.body.memberships).toEqual([]);
    expect(response.body.active).toBeNull();
  });
});

describe('accessPlan in GET /api/users/:id', () => {
  it('reports none when the member has no plan', async () => {
    const response = await detail(receptionA, memberA1.actor.userId);

    expect(response.status).toBe(200);
    expect(response.body.user.accessPlan).toEqual({
      status: 'none',
      plan: null,
      endsAt: null,
    });
  });

  it('reports the active plan and its end date', async () => {
    const endsAt = futureDate(30);
    await seedMembership(TENANT_A, memberA1.actor.userId, {
      startsAt: pastDate(1),
      endsAt,
    });

    const response = await detail(coachA, memberA1.actor.userId);

    expect(response.status).toBe(200);
    expect(response.body.user.accessPlan).toEqual({
      status: 'active',
      plan: 'monthly',
      endsAt: endsAt.toISOString(),
    });
  });

  it('reports expired for an elapsed or cancelled plan', async () => {
    await seedMembership(TENANT_A, memberA1.actor.userId, {
      startsAt: pastDate(90),
      endsAt: pastDate(60),
    });

    const expired = await detail(receptionA, memberA1.actor.userId);
    expect(expired.body.user.accessPlan.status).toBe('expired');
    expect(expired.body.user.accessPlan.plan).toBe('monthly');

    await clearBookingData();
    await seedUser(memberA1.actor.userId, {
      tenantId: TENANT_A,
      name: 'Member One',
      email: 'member1@tenant-a.test',
    });
    await seedMembership(TENANT_A, memberA1.actor.userId, {
      status: 'cancelled',
      startsAt: pastDate(10),
      endsAt: futureDate(20),
    });

    const cancelled = await detail(receptionA, memberA1.actor.userId);
    expect(cancelled.body.user.accessPlan.status).toBe('expired');
  });

  it('does not add accessPlan to the directory rows', async () => {
    await seedMembership(TENANT_A, memberA1.actor.userId, { endsAt: futureDate(30) });

    const response = await request(app)
      .get('/api/users?search=member')
      .set(readHeaders(receptionA));

    expect(response.status).toBe(200);
    expect(response.body.users.length).toBeGreaterThan(0);
    expect(response.body.users[0]).not.toHaveProperty('accessPlan');
  });
});
