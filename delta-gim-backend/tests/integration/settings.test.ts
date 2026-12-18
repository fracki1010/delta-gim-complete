import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { TenantSettingsModel } from '../../src/models/tenant-settings.js';
import { createSession, readHeaders, writeHeaders, type TestSession } from '../helpers/session.js';
import { TENANT_A, TENANT_B } from '../helpers/booking-fixtures.js';

const app = buildApp({ apiBasePath: '/api' });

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
  await TenantSettingsModel.init();

  adminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f921',
    email: 'admin@tenant-a.test',
    name: 'Admin A',
    tenantId: TENANT_A,
    roles: ['admin'],
  });
  receptionA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f922',
    email: 'reception@tenant-a.test',
    name: 'Reception A',
    tenantId: TENANT_A,
    roles: ['reception'],
  });
  memberA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f923',
    email: 'member@tenant-a.test',
    name: 'Member A',
    tenantId: TENANT_A,
    roles: ['member'],
  });
  superAdminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f924',
    email: 'root@tenant-a.test',
    name: 'Root A',
    tenantId: TENANT_A,
    roles: ['super_admin'],
  });
  adminB = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f925',
    email: 'admin@tenant-b.test',
    name: 'Admin B',
    tenantId: TENANT_B,
    roles: ['admin'],
  });
  tenantlessAdmin = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f926',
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
  await TenantSettingsModel.deleteMany({});
});

describe('GET /api/settings', () => {
  it('creates and returns default null settings on first read', async () => {
    const response = await request(app).get('/api/settings').set(readHeaders(adminA));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      settings: {
        whatsappNumber: null,
        supportHours: null,
        timezone: 'America/Argentina/Buenos_Aires',
        creditsPerClass: 1,
        generalCreditsForPersonal: 3,
        checkInGraceMinutes: 60,
        bookingCutoffMinutes: 60,
        memberCancelCutoffMinutes: null,
        memberDailyBookingLimit: null,
        bookingWindowDays: null,
        reminderLeadMinutes: 60,
        invitationExpiryDays: 7,
        creditPackages: [],
      },
    });
    expect(await TenantSettingsModel.countDocuments({})).toBe(1);
  });

  it('is readable by any authenticated actor of the tenant', async () => {
    const member = await request(app).get('/api/settings').set(readHeaders(memberA));
    const reception = await request(app).get('/api/settings').set(readHeaders(receptionA));

    expect(member.status).toBe(200);
    expect(reception.status).toBe(200);
  });

  it('requires a tenant in the token', async () => {
    const response = await request(app).get('/api/settings').set(readHeaders(tenantlessAdmin));

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('TENANT_REQUIRED');
  });
});

describe('PATCH /api/settings', () => {
  it('upserts the number and the support hours', async () => {
    const response = await request(app).patch('/api/settings').set(writeHeaders(adminA)).send({
      whatsappNumber: '+54 9 11 1234-5678',
      supportHours: 'Lunes a viernes de 8 a 22 h',
    });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      settings: {
        whatsappNumber: '+5491112345678',
        supportHours: 'Lunes a viernes de 8 a 22 h',
        timezone: 'America/Argentina/Buenos_Aires',
        creditsPerClass: 1,
        generalCreditsForPersonal: 3,
        checkInGraceMinutes: 60,
        bookingCutoffMinutes: 60,
        memberCancelCutoffMinutes: null,
        memberDailyBookingLimit: null,
        bookingWindowDays: null,
        reminderLeadMinutes: 60,
        invitationExpiryDays: 7,
        creditPackages: [],
      },
    });

    const stored = await request(app).get('/api/settings').set(readHeaders(adminA));
    expect(stored.body).toEqual(response.body);
    expect(await TenantSettingsModel.countDocuments({})).toBe(1);
  });

  it('normalizes a number without a leading plus to digits only', async () => {
    const response = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ whatsappNumber: '54 9 11 1234 5678' });

    expect(response.status).toBe(200);
    expect(response.body.settings.whatsappNumber).toBe('5491112345678');
  });

  it('clears a configured value with null', async () => {
    await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ whatsappNumber: '+5491112345678', supportHours: '9 a 18 h' });

    const response = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ whatsappNumber: null });

    expect(response.body.settings).toEqual({
      whatsappNumber: null,
      supportHours: '9 a 18 h',
      timezone: 'America/Argentina/Buenos_Aires',
      creditsPerClass: 1,
      generalCreditsForPersonal: 3,
      checkInGraceMinutes: 60,
      bookingCutoffMinutes: 60,
      memberCancelCutoffMinutes: null,
      memberDailyBookingLimit: null,
      bookingWindowDays: null,
      reminderLeadMinutes: 60,
      invitationExpiryDays: 7,
      creditPackages: [],
    });
  });

  it('treats a blank form field as clearing the value', async () => {
    const response = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ whatsappNumber: '   ', supportHours: '' });

    expect(response.status).toBe(200);
    expect(response.body.settings).toEqual({
      whatsappNumber: null,
      supportHours: null,
      timezone: 'America/Argentina/Buenos_Aires',
      creditsPerClass: 1,
      generalCreditsForPersonal: 3,
      checkInGraceMinutes: 60,
      bookingCutoffMinutes: 60,
      memberCancelCutoffMinutes: null,
      memberDailyBookingLimit: null,
      bookingWindowDays: null,
      reminderLeadMinutes: 60,
      invitationExpiryDays: 7,
      creditPackages: [],
    });
  });

  it('is admin-only and lets super_admin through', async () => {
    const body = { whatsappNumber: '+5491112345678' };

    const member = await request(app).patch('/api/settings').set(writeHeaders(memberA)).send(body);
    const reception = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(receptionA))
      .send(body);
    const superAdmin = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(superAdminA))
      .send(body);

    expect(member.status).toBe(403);
    expect(member.body.error.code).toBe('FORBIDDEN');
    expect(reception.status).toBe(403);
    expect(superAdmin.status).toBe(200);
  });

  it('rejects a number with letters', async () => {
    const response = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ whatsappNumber: 'llamame al 1234' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'whatsappNumber',
          message: expect.stringContaining('números, espacios, guiones'),
        }),
      ]),
    );
  });

  it('rejects a number outside the 8-15 digit range', async () => {
    const short = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ whatsappNumber: '1234567' });
    const long = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ whatsappNumber: '+1234567890123456' });

    expect(short.status).toBe(400);
    expect(short.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'whatsappNumber',
          message: 'El WhatsApp debe tener entre 8 y 15 dígitos',
        }),
      ]),
    );
    expect(long.status).toBe(400);
  });

  it('rejects an overlong support-hours text', async () => {
    const response = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ supportHours: 'x'.repeat(121) });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('pricing settings', () => {
  it('upserts the default credits and the package catalog', async () => {
    const response = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({
        creditsPerClass: 3,
        creditPackages: [
          { name: 'Pack 4', credits: 4, price: 12000, validityDays: 30 },
          { name: 'Pack 10', credits: 10, price: 26000, validityDays: 60 },
        ],
      });

    expect(response.status).toBe(200);
    expect(response.body.settings).toMatchObject({
      creditsPerClass: 3,
      creditPackages: [
        { name: 'Pack 4', credits: 4, price: 12000, validityDays: 30 },
        { name: 'Pack 10', credits: 10, price: 26000, validityDays: 60 },
      ],
    });

    const stored = await request(app).get('/api/settings').set(readHeaders(adminA));
    expect(stored.body).toEqual(response.body);
  });

  it('replaces the package catalog wholesale and accepts an empty list', async () => {
    await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ creditPackages: [{ name: 'Pack 4', credits: 4, price: 12000, validityDays: 30 }] });

    const replaced = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ creditPackages: [{ name: 'Pack 8', credits: 8, price: 20000, validityDays: 45 }] });
    expect(replaced.body.settings.creditPackages).toEqual([
      { name: 'Pack 8', credits: 8, price: 20000, validityDays: 45, kind: 'general' },
    ]);

    const cleared = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ creditPackages: [] });
    expect(cleared.body.settings.creditPackages).toEqual([]);
  });

  it('rejects negative or non-integer pricing values', async () => {
    const negativePrice = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ creditPackages: [{ name: 'Bad', credits: 1, price: -1, validityDays: 30 }] });
    const zeroCredits = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ creditPackages: [{ name: 'Bad', credits: 0, price: 100, validityDays: 30 }] });
    const zeroValidity = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ creditPackages: [{ name: 'Bad', credits: 1, price: 100, validityDays: 0 }] });
    const fractionalCredits = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ creditsPerClass: 1.5 });

    for (const response of [negativePrice, zeroCredits, zeroValidity, fractionalCredits]) {
      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('rejects an overlong package name and more than 20 packages', async () => {
    const longName = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({
        creditPackages: [{ name: 'x'.repeat(41), credits: 1, price: 100, validityDays: 30 }],
      });
    const tooMany = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({
        creditPackages: Array.from({ length: 21 }, (_, index) => ({
          name: `Pack ${index}`,
          credits: 1,
          price: 100,
          validityDays: 30,
        })),
      });

    expect(longName.status).toBe(400);
    expect(longName.body.error.code).toBe('VALIDATION_ERROR');
    expect(tooMany.status).toBe(400);
  });

  it('is admin-only', async () => {
    const response = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(memberA))
      .send({ creditsPerClass: 2 });

    expect(response.status).toBe(403);
  });
});

describe('check-in grace settings', () => {
  it('defaults to 60 minutes and persists an override', async () => {
    const initial = await request(app).get('/api/settings').set(readHeaders(adminA));
    expect(initial.body.settings.checkInGraceMinutes).toBe(60);

    const updated = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ checkInGraceMinutes: 15 });
    expect(updated.status).toBe(200);
    expect(updated.body.settings.checkInGraceMinutes).toBe(15);

    const stored = await request(app).get('/api/settings').set(readHeaders(adminA));
    expect(stored.body.settings.checkInGraceMinutes).toBe(15);
  });

  it('accepts the 0 and 1440 boundaries', async () => {
    const zero = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ checkInGraceMinutes: 0 });
    const max = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ checkInGraceMinutes: 1440 });

    expect(zero.status).toBe(200);
    expect(zero.body.settings.checkInGraceMinutes).toBe(0);
    expect(max.status).toBe(200);
    expect(max.body.settings.checkInGraceMinutes).toBe(1440);
  });

  it('rejects negative, fractional, and out-of-range values', async () => {
    for (const value of [-1, 1.5, 1441]) {
      const response = await request(app)
        .patch('/api/settings')
        .set(writeHeaders(adminA))
        .send({ checkInGraceMinutes: value });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('is tenant-scoped', async () => {
    await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ checkInGraceMinutes: 15 });

    const tenantB = await request(app).get('/api/settings').set(readHeaders(adminB));

    expect(tenantB.body.settings.checkInGraceMinutes).toBe(60);
  });
});

describe('tenant isolation', () => {
  it('keeps each tenant settings separate', async () => {
    await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ whatsappNumber: '+5491112345678', supportHours: '9 a 18 h' });

    const tenantB = await request(app).get('/api/settings').set(readHeaders(adminB));

    expect(tenantB.status).toBe(200);
    expect(tenantB.body.settings).toEqual({
      whatsappNumber: null,
      supportHours: null,
      timezone: 'America/Argentina/Buenos_Aires',
      creditsPerClass: 1,
      generalCreditsForPersonal: 3,
      checkInGraceMinutes: 60,
      bookingCutoffMinutes: 60,
      memberCancelCutoffMinutes: null,
      memberDailyBookingLimit: null,
      bookingWindowDays: null,
      reminderLeadMinutes: 60,
      invitationExpiryDays: 7,
      creditPackages: [],
    });
    expect(await TenantSettingsModel.countDocuments({})).toBe(2);

    const tenantA = await request(app).get('/api/settings').set(readHeaders(adminA));
    expect(tenantA.body.settings.whatsappNumber).toBe('+5491112345678');
  });

  it('does not let another tenant admin overwrite the first tenant', async () => {
    await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ whatsappNumber: '+5491112345678' });

    await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminB))
      .send({ whatsappNumber: '+5492222222222' });

    const tenantA = await request(app).get('/api/settings').set(readHeaders(adminA));
    const tenantB = await request(app).get('/api/settings').set(readHeaders(adminB));

    expect(tenantA.body.settings.whatsappNumber).toBe('+5491112345678');
    expect(tenantB.body.settings.whatsappNumber).toBe('+5492222222222');
  });
});

describe('timezone settings', () => {
  it('defaults to the gym zone and can be changed by an admin', async () => {
    const initial = await request(app).get('/api/settings').set(readHeaders(adminA));
    expect(initial.body.settings.timezone).toBe('America/Argentina/Buenos_Aires');

    const updated = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ timezone: 'America/New_York' });

    expect(updated.status).toBe(200);
    expect(updated.body.settings.timezone).toBe('America/New_York');

    const stored = await request(app).get('/api/settings').set(readHeaders(adminA));
    expect(stored.body.settings.timezone).toBe('America/New_York');
  });

  it('rejects a zone that is not a valid IANA identifier', async () => {
    const response = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ timezone: 'Mars/Olympus' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: 'timezone' })]),
    );
  });

  it('stores the booking cutoff and rejects values outside 0..10080', async () => {
    const updated = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ bookingCutoffMinutes: 30 });
    expect(updated.status).toBe(200);
    expect(updated.body.settings.bookingCutoffMinutes).toBe(30);

    const negative = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ bookingCutoffMinutes: -1 });
    expect(negative.status).toBe(400);

    const tooLarge = await request(app)
      .patch('/api/settings')
      .set(writeHeaders(adminA))
      .send({ bookingCutoffMinutes: 10081 });
    expect(tooLarge.status).toBe(400);
  });
});
