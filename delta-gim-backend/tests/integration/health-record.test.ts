import { openHealthRecord } from '../../src/lib/health-data.js';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request, { type Response as SupertestResponse } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { UserModel } from '../../src/models/user.js';
import { createSession, readHeaders, writeHeaders, type TestSession } from '../helpers/session.js';
import { TENANT_A, TENANT_B } from '../helpers/booking-fixtures.js';

const app = buildApp({ apiBasePath: '/api' });

const ALICE_A = '64b7f0c2f1a2b3c4d5e6f811';
const ALICE_B = '64b7f0c2f1a2b3c4d5e6f812';

let mongo: MongoMemoryServer;
let receptionA: TestSession;
let adminA: TestSession;
let coachA: TestSession;
let memberA: TestSession;
let aliceMember: TestSession;
let superAdminA: TestSession;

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
  adminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f822',
    email: 'admin@tenant-a.test',
    name: 'Admin A',
    tenantId: TENANT_A,
    roles: ['admin'],
  });
  coachA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f823',
    email: 'coach@tenant-a.test',
    name: 'Coach A',
    tenantId: TENANT_A,
    roles: ['coach'],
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
  // A member session bound to the seeded Alice record, for the self endpoint.
  aliceMember = await createSession({
    userId: ALICE_A,
    email: 'alice@tenant-a.test',
    name: 'Alice Runner',
    tenantId: TENANT_A,
    roles: ['member'],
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
      memberNumber: 1,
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

const EMERGENCY_CONTACT = {
  name: 'Jane Runner',
  relationship: 'Mother',
  phone: '+54 11 5555 1234',
};

const FULL_RECORD = {
  bloodType: 'O+',
  insurance: 'OSDE',
  doctorName: 'Dr. House',
  conditions: ['asthma', 'other'],
  otherCondition: 'mild vertigo',
  allergies: 'Penicillin',
  medications: 'Salbutamol',
  restrictions: 'No high-impact classes',
  emergencyContact: EMERGENCY_CONTACT,
  emergencyContact2: {
    name: 'John Runner',
    relationship: 'Father',
    phone: '+54 11 5555 5678',
  },
  notes: 'Carries an inhaler',
};

function saveHealth(
  actor: TestSession,
  id: string,
  body: Record<string, unknown>,
): Promise<SupertestResponse> {
  return request(app).put(`/api/users/${id}/health`).set(writeHeaders(actor)).send(body);
}

function readDetail(actor: TestSession, id: string): Promise<SupertestResponse> {
  return request(app).get(`/api/users/${id}`).set(readHeaders(actor));
}

describe('PUT /api/users/:id/health', () => {
  it('stores the record and returns it with the derived summary', async () => {
    const response = await saveHealth(receptionA, ALICE_A, FULL_RECORD);

    expect(response.status).toBe(200);
    expect(response.body.user.healthRecord).toMatchObject({
      bloodType: 'O+',
      insurance: 'OSDE',
      doctorName: 'Dr. House',
      conditions: ['asthma', 'other'],
      otherCondition: 'mild vertigo',
      allergies: 'Penicillin',
      medications: 'Salbutamol',
      restrictions: 'No high-impact classes',
      emergencyContact: EMERGENCY_CONTACT,
      emergencyContact2: {
        name: 'John Runner',
        relationship: 'Father',
        phone: '+54 11 5555 5678',
      },
      notes: 'Carries an inhaler',
      declaredBy: receptionA.actor.userId,
      declaredAt: expect.any(String),
    });
    expect(response.body.user.healthSummary).toEqual({
      alert: true,
      conditions: ['asthma', 'other'],
      allergies: true,
      restrictions: true,
    });

    const stored = await UserModel.findById(ALICE_A).lean();
    expect(openHealthRecord(stored?.healthRecord ?? null)?.declaredBy?.toString()).toBe(
      receptionA.actor.userId,
    );
    expect(openHealthRecord(stored?.healthRecord ?? null)?.declaredAt).toBeInstanceOf(Date);
  });

  it('round-trips the record through the member detail view', async () => {
    await saveHealth(receptionA, ALICE_A, FULL_RECORD);

    const detail = await readDetail(receptionA, ALICE_A);

    expect(detail.status).toBe(200);
    expect(detail.body.user.healthRecord).toMatchObject({
      bloodType: 'O+',
      conditions: ['asthma', 'other'],
      emergencyContact: EMERGENCY_CONTACT,
      declaredBy: receptionA.actor.userId,
    });
    expect(detail.body.user.healthSummary).toEqual({
      alert: true,
      conditions: ['asthma', 'other'],
      allergies: true,
      restrictions: true,
    });
  });

  it('returns null record and a quiet summary for a member without a record', async () => {
    const detail = await readDetail(receptionA, ALICE_A);

    expect(detail.status).toBe(200);
    expect(detail.body.user.healthRecord).toBeNull();
    expect(detail.body.user.healthSummary).toEqual({
      alert: false,
      conditions: [],
      allergies: false,
      restrictions: false,
    });
  });

  it('lets an admin and a super_admin save the record', async () => {
    const admin = await saveHealth(adminA, ALICE_A, FULL_RECORD);
    const superAdmin = await saveHealth(superAdminA, ALICE_A, FULL_RECORD);

    expect(admin.status).toBe(200);
    expect(superAdmin.status).toBe(200);
  });

  it('requires otherCondition when `other` is selected', async () => {
    const response = await saveHealth(receptionA, ALICE_A, {
      conditions: ['other'],
      emergencyContact: EMERGENCY_CONTACT,
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(JSON.stringify(response.body)).toContain('describe la otra condición');
  });

  it('rejects a record without an emergency contact', async () => {
    const response = await saveHealth(receptionA, ALICE_A, { conditions: ['asthma'] });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(
      (response.body.error.details as { path: string }[]).some((issue) =>
        issue.path.startsWith('emergencyContact'),
      ),
    ).toBe(true);
  });

  it('rejects a blood type longer than five characters', async () => {
    const response = await saveHealth(receptionA, ALICE_A, {
      bloodType: 'AB-positive',
      conditions: [],
      emergencyContact: EMERGENCY_CONTACT,
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(JSON.stringify(response.body)).toContain('no puede superar 5 caracteres');
  });

  it('forbids coaches and members from saving the record', async () => {
    const coach = await saveHealth(coachA, ALICE_A, FULL_RECORD);
    const member = await saveHealth(memberA, ALICE_A, FULL_RECORD);

    expect(coach.status).toBe(403);
    expect(coach.body.error.code).toBe('FORBIDDEN');
    expect(member.status).toBe(403);
    expect(member.body.error.code).toBe('FORBIDDEN');
  });

  it('hides another tenant member behind a 404 and stores nothing', async () => {
    const response = await saveHealth(receptionA, ALICE_B, FULL_RECORD);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('USER_NOT_FOUND');
    expect((await UserModel.findById(ALICE_B).lean())?.healthRecord ?? null).toBeNull();
  });
});

describe('GET /api/users/:id medical record visibility', () => {
  it('returns the full record to reception, admin, and super_admin', async () => {
    await saveHealth(receptionA, ALICE_A, FULL_RECORD);

    for (const actor of [receptionA, adminA, superAdminA]) {
      const detail = await readDetail(actor, ALICE_A);

      expect(detail.status).toBe(200);
      expect(detail.body.user.healthRecord).toMatchObject({
        bloodType: 'O+',
        conditions: ['asthma', 'other'],
        allergies: 'Penicillin',
        emergencyContact: EMERGENCY_CONTACT,
        notes: 'Carries an inhaler',
      });
      expect(detail.body.user.healthSummary).toEqual({
        alert: true,
        conditions: ['asthma', 'other'],
        allergies: true,
        restrictions: true,
      });
    }
  });

  it('redacts the record body for coaches but keeps the medical alert', async () => {
    await saveHealth(receptionA, ALICE_A, FULL_RECORD);

    const detail = await readDetail(coachA, ALICE_A);

    expect(detail.status).toBe(200);
    expect(detail.body.user.healthRecord).toBeNull();
    expect(detail.body.user.healthSummary).toEqual({
      alert: true,
      conditions: [],
      allergies: false,
      restrictions: false,
    });

    // Nothing from the record itself may reach a coach over the wire.
    const wire = JSON.stringify(detail.body);
    expect(wire).not.toContain('asthma');
    expect(wire).not.toContain('Penicillin');
    expect(wire).not.toContain('Jane Runner');
    expect(wire).not.toContain('Carries an inhaler');
  });

  it('returns a quiet alert to coaches when the member has no record', async () => {
    const detail = await readDetail(coachA, ALICE_A);

    expect(detail.status).toBe(200);
    expect(detail.body.user.healthRecord).toBeNull();
    expect(detail.body.user.healthSummary).toEqual({
      alert: false,
      conditions: [],
      allergies: false,
      restrictions: false,
    });
  });
});

describe('GET /api/users/me/health', () => {
  it('returns the caller record, summary and certificate state', async () => {
    await saveHealth(receptionA, ALICE_A, FULL_RECORD);

    const response = await request(app).get('/api/users/me/health').set(readHeaders(aliceMember));

    expect(response.status).toBe(200);
    expect(response.body.healthRecord).toMatchObject({
      bloodType: 'O+',
      conditions: ['asthma', 'other'],
      emergencyContact: EMERGENCY_CONTACT,
    });
    expect(response.body.healthSummary).toEqual({
      alert: true,
      conditions: ['asthma', 'other'],
      allergies: true,
      restrictions: true,
    });
    expect(response.body.medical).toEqual({ status: 'none', expiresAt: null });
  });

  it('returns an empty record for a member without one', async () => {
    const response = await request(app).get('/api/users/me/health').set(readHeaders(aliceMember));

    expect(response.status).toBe(200);
    expect(response.body.healthRecord).toBeNull();
    expect(response.body.healthSummary).toEqual({
      alert: false,
      conditions: [],
      allergies: false,
      restrictions: false,
    });
  });

  it('forbids non-member actors from reading the member endpoint', async () => {
    const coach = await request(app).get('/api/users/me/health').set(readHeaders(coachA));

    expect(coach.status).toBe(403);
    expect(coach.body.error.code).toBe('FORBIDDEN');
  });
});
