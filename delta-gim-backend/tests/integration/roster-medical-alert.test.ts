import { MongoMemoryServer } from 'mongodb-memory-server';
import request, { type Response as SupertestResponse } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { BookingModel } from '../../src/models/booking.js';
import { UserModel } from '../../src/models/user.js';
import {
  clearBookingData,
  seedActivity,
  seedBooking,
  seedSession,
  seedUser,
  TENANT_A,
} from '../helpers/booking-fixtures.js';
import { createSession, readHeaders, writeHeaders, type TestSession } from '../helpers/session.js';

const app = buildApp({ apiBasePath: '/api' });

const EMERGENCY_CONTACT = {
  name: 'Jane Runner',
  relationship: 'Mother',
  phone: '+54 11 5555 1234',
};

let mongo: MongoMemoryServer;
let receptionA: TestSession;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
  await Promise.all([UserModel.init(), BookingModel.init()]);

  receptionA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f841',
    email: 'reception@tenant-a.test',
    name: 'Reception A',
    tenantId: TENANT_A,
    roles: ['reception'],
  });
});

afterAll(async () => {
  await disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await clearBookingData();
});

function saveHealth(id: string, body: Record<string, unknown>): Promise<SupertestResponse> {
  return request(app).put(`/api/users/${id}/health`).set(writeHeaders(receptionA)).send(body);
}

describe('GET /api/sessions/:id/bookings medical alert', () => {
  it('flags booked members with conditions or allergies and clears the rest', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 5, bookedCount: 3 });

    const withConditions = '64b7f0c2f1a2b3c4d5e6f831';
    const withAllergies = '64b7f0c2f1a2b3c4d5e6f832';
    const withoutAlert = '64b7f0c2f1a2b3c4d5e6f833';

    await seedUser(withConditions, {
      tenantId: TENANT_A,
      name: 'Condition Member',
      email: 'condition@tenant-a.test',
    });
    await seedUser(withAllergies, {
      tenantId: TENANT_A,
      name: 'Allergy Member',
      email: 'allergy@tenant-a.test',
    });
    await seedUser(withoutAlert, {
      tenantId: TENANT_A,
      name: 'Quiet Member',
      email: 'quiet@tenant-a.test',
    });

    await seedBooking(TENANT_A, sessionId, withConditions);
    await seedBooking(TENANT_A, sessionId, withAllergies);
    await seedBooking(TENANT_A, sessionId, withoutAlert);

    await saveHealth(withConditions, {
      conditions: ['cardiac'],
      emergencyContact: EMERGENCY_CONTACT,
    });
    await saveHealth(withAllergies, {
      allergies: 'Peanuts',
      emergencyContact: EMERGENCY_CONTACT,
    });
    await saveHealth(withoutAlert, {
      emergencyContact: EMERGENCY_CONTACT,
    });

    const roster = await request(app)
      .get(`/api/sessions/${sessionId}/bookings`)
      .set(readHeaders(receptionA));

    expect(roster.status).toBe(200);
    const alerts = Object.fromEntries(
      roster.body.bookings.map((booking: { userId: string; medicalAlert: boolean }) => [
        booking.userId,
        booking.medicalAlert,
      ]),
    );
    expect(alerts).toMatchObject({
      [withConditions]: true,
      [withAllergies]: true,
      [withoutAlert]: false,
    });
    // The roster exposes the flag, never the underlying record.
    expect(JSON.stringify(roster.body)).not.toContain('Peanuts');
    expect(JSON.stringify(roster.body)).not.toContain('cardiac');
  });
});
