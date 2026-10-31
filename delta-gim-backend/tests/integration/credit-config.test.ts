import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { FeePaymentModel } from '../../src/models/fee-payment.js';
import { createSession, readHeaders, writeHeaders, type TestSession } from '../helpers/session.js';
import {
  clearBookingData,
  futureDate,
  seedPass,
  seedUser,
  TENANT_A,
} from '../helpers/booking-fixtures.js';

const app = buildApp({ apiBasePath: '/api' });

let mongo: MongoMemoryServer;
let memberA1: TestSession;
let receptionA: TestSession;
let adminA: TestSession;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());

  memberA1 = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6fd21',
    email: 'member1@tenant-a.test',
    name: 'Member One',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  receptionA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6fd22',
    email: 'reception@tenant-a.test',
    name: 'Reception A',
    tenantId: TENANT_A,
    roles: ['reception'],
  });
  adminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6fd23',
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
  await clearBookingData();
  await seedUser(memberA1.actor.userId, {
    tenantId: TENANT_A,
    name: 'Member One',
    email: 'member1@tenant-a.test',
  });
});

function grantRequest(session: TestSession, body: Record<string, unknown>) {
  return request(app).post('/api/passes').set(writeHeaders(session)).send(body);
}

describe('pass families and summary', () => {
  it('defaults a granted pass to general and accepts personal', async () => {
    const general = await grantRequest(receptionA, {
      userId: memberA1.actor.userId,
      credits: 4,
      expiresAt: futureDate(30).toISOString(),
    });
    const personal = await grantRequest(receptionA, {
      userId: memberA1.actor.userId,
      credits: 2,
      expiresAt: futureDate(30).toISOString(),
      creditKind: 'personal',
    });

    expect(general.status).toBe(201);
    expect(general.body.pass.creditKind).toBe('general');
    expect(personal.status).toBe(201);
    expect(personal.body.pass.creditKind).toBe('personal');
  });

  it('rejects an unknown credit kind on a grant', async () => {
    const response = await grantRequest(receptionA, {
      userId: memberA1.actor.userId,
      credits: 2,
      expiresAt: futureDate(30).toISOString(),
      creditKind: 'vip',
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('exposes general and personal balances while keeping the total', async () => {
    await seedPass(TENANT_A, memberA1.actor.userId, { credits: 3 });
    await seedPass(TENANT_A, memberA1.actor.userId, { credits: 2, creditKind: 'personal' });

    const response = await request(app).get('/api/passes/me').set(readHeaders(memberA1));

    expect(response.status).toBe(200);
    expect(response.body.summary).toMatchObject({
      availableCredits: 5,
      generalCredits: 3,
      personalCredits: 2,
    });
  });

  it('tags a personalized sale in the ledger note', async () => {
    const response = await grantRequest(receptionA, {
      userId: memberA1.actor.userId,
      credits: 4,
      expiresAt: futureDate(30).toISOString(),
      price: 30000,
      packageName: 'Pack personal',
      creditKind: 'personal',
    });

    expect(response.status).toBe(201);

    const payment = await FeePaymentModel.findOne({
      userId: new Types.ObjectId(memberA1.actor.userId),
    }).lean();
    expect(payment?.note).toBe('Pack personal (personal)');
  });
});

describe('activity credit kind', () => {
  const BASE_ACTIVITY = {
    name: 'Personal Training',
    category: 'strength',
    durationMinutes: 60,
    defaultCapacity: 1,
  } as const;

  it('defaults to general and accepts personal', async () => {
    const general = await request(app)
      .post('/api/activities')
      .set(writeHeaders(adminA))
      .send(BASE_ACTIVITY);
    const personal = await request(app)
      .post('/api/activities')
      .set(writeHeaders(adminA))
      .send({ ...BASE_ACTIVITY, name: 'PT', creditKind: 'personal' });

    expect(general.status).toBe(201);
    expect(general.body.activity.creditKind).toBe('general');
    expect(personal.status).toBe(201);
    expect(personal.body.activity.creditKind).toBe('personal');
  });

  it('rejects an unknown credit kind', async () => {
    const response = await request(app)
      .post('/api/activities')
      .set(writeHeaders(adminA))
      .send({ ...BASE_ACTIVITY, creditKind: 'vip' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('updates the credit kind on an existing activity', async () => {
    const created = await request(app)
      .post('/api/activities')
      .set(writeHeaders(adminA))
      .send(BASE_ACTIVITY);
    const activityId = created.body.activity.id as string;

    const updated = await request(app)
      .patch(`/api/activities/${activityId}`)
      .set(writeHeaders(adminA))
      .send({ creditKind: 'personal' });

    expect(updated.status).toBe(200);
    expect(updated.body.activity.creditKind).toBe('personal');
  });
});

describe('settings credit families', () => {
  it('defaults generalCreditsForPersonal to three and exposes it', async () => {
    const response = await request(app).get('/api/settings').set(readHeaders(adminA));

    expect(response.status).toBe(200);
    expect(response.body.settings.generalCreditsForPersonal).toBe(3);
  });

  it('validates and stores generalCreditsForPersonal', async () => {
    const zero = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ generalCreditsForPersonal: 0 });
    const fractional = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ generalCreditsForPersonal: 1.5 });
    const valid = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ generalCreditsForPersonal: 5 });

    expect(zero.status).toBe(400);
    expect(fractional.status).toBe(400);
    expect(valid.status).toBe(200);
    expect(valid.body.settings.generalCreditsForPersonal).toBe(5);
  });

  it('defaults package kind to general and accepts personal', async () => {
    const response = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({
        creditPackages: [
          { name: 'General Pack', credits: 10, price: 20000, validityDays: 30 },
          {
            name: 'Personal Pack',
            credits: 4,
            price: 30000,
            validityDays: 30,
            kind: 'personal',
          },
        ],
      });

    expect(response.status).toBe(200);
    expect(response.body.settings.creditPackages.map((pkg: { kind: string }) => pkg.kind)).toEqual([
      'general',
      'personal',
    ]);
  });

  it('rejects an unknown package kind', async () => {
    const response = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({
        creditPackages: [{ name: 'Bad', credits: 1, price: 100, validityDays: 30, kind: 'vip' }],
      });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});
