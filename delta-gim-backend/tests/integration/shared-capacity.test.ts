import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { ActivityModel } from '../../src/models/activity.js';
import { BookingModel } from '../../src/models/booking.js';
import { ScheduledSessionModel } from '../../src/models/scheduled-session.js';
import { SessionPoolModel } from '../../src/models/session-pool.js';
import { UserModel } from '../../src/models/user.js';
import { WaitlistEntryModel } from '../../src/models/waitlist-entry.js';
import { noopNotificationPort } from '../../src/modules/bookings/ports.js';
import { createPassService } from '../../src/modules/passes/passes.service.js';
import { promoteNextWaiter } from '../../src/modules/waitlist/promotion.js';
import { createSession, readHeaders, writeHeaders, type TestSession } from '../helpers/session.js';
import {
  clearBookingData,
  futureDate,
  seedActivity,
  seedPass,
  seedSession,
  TENANT_A,
} from '../helpers/booking-fixtures.js';

const app = buildApp({ apiBasePath: '/api' });

let mongo: MongoMemoryServer;
let adminA: TestSession;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
  await Promise.all([
    ActivityModel.init(),
    ScheduledSessionModel.init(),
    SessionPoolModel.init(),
    BookingModel.init(),
    WaitlistEntryModel.init(),
    UserModel.init(),
  ]);

  adminA = await createSession({
    userId: '64b7f0c2f1a2b3c4d5e6f730',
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
});

let memberSequence = 0;

async function makeMember(label: string): Promise<TestSession> {
  memberSequence += 1;
  const userId = new Types.ObjectId().toString();
  const session = await createSession({
    userId,
    email: `${label}-${memberSequence}@tenant-a.test`,
    name: label,
    tenantId: TENANT_A,
    roles: ['member'],
  });
  // Every booker needs a usable bundle; pool claims never bypass the ledger.
  await seedPass(TENANT_A, userId, { credits: 100 });
  return session;
}

function book(member: TestSession, sessionId: string) {
  return request(app).post(`/api/sessions/${sessionId}/bookings`).set(writeHeaders(member));
}

function cancel(member: TestSession, bookingId: string) {
  return request(app).delete(`/api/bookings/${bookingId}`).set(writeHeaders(member));
}

async function seedPair(largeCapacity = 4, smallCapacity = 2) {
  const startAt = futureDate(7);
  const largeActivity = await seedActivity(TENANT_A);
  const smallActivity = await seedActivity(TENANT_A);
  const largeId = await seedSession(TENANT_A, largeActivity, {
    startAt,
    capacity: largeCapacity,
  });
  const smallId = await seedSession(TENANT_A, smallActivity, {
    startAt,
    capacity: smallCapacity,
  });

  return { startAt, largeId, smallId };
}

async function poolFor(startAt: Date) {
  return SessionPoolModel.findOne({
    tenantId: new Types.ObjectId(TENANT_A),
    startsAt: startAt,
  }).lean();
}

async function bookIds(
  members: readonly TestSession[],
  sessionId: string,
): Promise<(string | null)[]> {
  const ids: (string | null)[] = [];
  for (const member of members) {
    const response = await book(member, sessionId);
    ids.push(response.status === 201 ? (response.body.booking.id as string) : null);
  }
  return ids;
}

describe('shared capacity pool', () => {
  it('lets the four-seat class use the whole six-seat pool while the two-seat class is empty', async () => {
    const { startAt, largeId, smallId } = await seedPair();
    const members = await Promise.all(
      Array.from({ length: 8 }, (_, index) => makeMember(`pool-${index}`)),
    );

    const largeResponses = [];
    for (const member of members.slice(0, 7)) {
      largeResponses.push(await book(member, largeId));
    }

    expect(largeResponses.slice(0, 6).every((response) => response.status === 201)).toBe(true);
    expect(largeResponses[6]?.status).toBe(409);
    expect(largeResponses[6]?.body.error.code).toBe('SESSION_FULL');

    const large = await ScheduledSessionModel.findById(largeId).lean();
    const small = await ScheduledSessionModel.findById(smallId).lean();
    const pool = await poolFor(startAt);

    expect(large?.bookedCount).toBe(6);
    expect(small?.bookedCount).toBe(0);
    expect(pool).toMatchObject({ capacity: 6, bookedCount: 6 });

    // The sibling card is sold out too: one session may fill the whole pool.
    const sibling = await book(members[7]!, smallId);
    expect(sibling.status).toBe(409);
    expect(sibling.body.error.code).toBe('SESSION_FULL');
  });

  it('stops the four-seat class at four when the two-seat class booked its two', async () => {
    const { largeId, smallId } = await seedPair();
    const members = await Promise.all(
      Array.from({ length: 8 }, (_, index) => makeMember(`fill-small-${index}`)),
    );

    const smallIds = await bookIds(members.slice(0, 2), smallId);
    expect(smallIds.every((id) => id !== null)).toBe(true);

    const largeResponses = [];
    for (const member of members.slice(2, 8)) {
      largeResponses.push(await book(member, largeId));
    }

    expect(largeResponses.slice(0, 4).every((response) => response.status === 201)).toBe(true);
    expect(largeResponses[4]?.status).toBe(409);
    expect(largeResponses[4]?.body.error.code).toBe('SESSION_FULL');

    expect((await ScheduledSessionModel.findById(largeId).lean())?.bookedCount).toBe(4);
    expect((await ScheduledSessionModel.findById(smallId).lean())?.bookedCount).toBe(2);
  });

  it('fills the pool from either direction and blocks the sibling once it is full', async () => {
    const first = await seedPair();
    const firstMembers = await Promise.all(
      Array.from({ length: 7 }, (_, index) => makeMember(`dir-a-${index}`)),
    );

    await bookIds(firstMembers.slice(0, 6), first.largeId);
    const blockedSmall = await book(firstMembers[6]!, first.smallId);
    expect(blockedSmall.status).toBe(409);
    expect(blockedSmall.body.error.code).toBe('SESSION_FULL');

    await clearBookingData();

    const second = await seedPair();
    const secondMembers = await Promise.all(
      Array.from({ length: 7 }, (_, index) => makeMember(`dir-b-${index}`)),
    );

    await bookIds(secondMembers.slice(0, 2), second.smallId);
    const largeIds = await bookIds(secondMembers.slice(2, 6), second.largeId);
    expect(largeIds.every((id) => id !== null)).toBe(true);

    const blockedLarge = await book(secondMembers[6]!, second.largeId);
    expect(blockedLarge.status).toBe(409);
    expect(blockedLarge.body.error.code).toBe('SESSION_FULL');
  });

  it('shows the shared pool remaining on both agenda cards', async () => {
    const { startAt, largeId, smallId } = await seedPair();
    const members = await Promise.all(
      Array.from({ length: 6 }, (_, index) => makeMember(`agenda-${index}`)),
    );

    await bookIds(members, largeId);

    const response = await request(app)
      .get(
        `/api/sessions?from=${new Date(startAt.getTime() - 3_600_000).toISOString()}` +
          `&to=${new Date(startAt.getTime() + 3_600_000).toISOString()}`,
      )
      .set(readHeaders(members[0]!));

    expect(response.status).toBe(200);
    const views = response.body.sessions as {
      id: string;
      bookedCount: number;
      availableSpots: number;
    }[];
    const large = views.find((view) => view.id === largeId);
    const small = views.find((view) => view.id === smallId);

    expect(large).toMatchObject({ bookedCount: 6, availableSpots: 0 });
    // The small card keeps its own counter but reports the shared pool.
    expect(small).toMatchObject({ bookedCount: 0, availableSpots: 0 });
  });

  it('frees a pool seat when a booking is cancelled', async () => {
    const { startAt, largeId, smallId } = await seedPair();
    const members = await Promise.all(
      Array.from({ length: 8 }, (_, index) => makeMember(`cancel-${index}`)),
    );

    const largeIds = await bookIds(members.slice(0, 4), largeId);
    const smallIds = await bookIds(members.slice(4, 6), smallId);
    expect([...largeIds, ...smallIds].every((id) => id !== null)).toBe(true);

    expect(await poolFor(startAt)).toMatchObject({ capacity: 6, bookedCount: 6 });

    const cancelSmall = await cancel(members[4]!, smallIds[0]!);
    expect(cancelSmall.status).toBe(204);
    expect(await poolFor(startAt)).toMatchObject({ capacity: 6, bookedCount: 5 });

    const refill = await book(members[6]!, largeId);
    expect(refill.status).toBe(201);
    expect((await ScheduledSessionModel.findById(largeId).lean())?.bookedCount).toBe(5);
    expect(await poolFor(startAt)).toMatchObject({ capacity: 6, bookedCount: 6 });

    const cancelLarge = await cancel(members[0]!, largeIds[0]!);
    expect(cancelLarge.status).toBe(204);
    const smallRefill = await book(members[7]!, smallId);
    expect(smallRefill.status).toBe(201);
    expect((await ScheduledSessionModel.findById(smallId).lean())?.bookedCount).toBe(2);
    expect(await poolFor(startAt)).toMatchObject({ capacity: 6, bookedCount: 6 });
  });

  it('treats the pool, not the nominal cap, as sold out for the waitlist', async () => {
    const { startAt, largeId, smallId } = await seedPair();
    const members = await Promise.all(
      Array.from({ length: 8 }, (_, index) => makeMember(`waitlist-${index}`)),
    );

    const largeIds = await bookIds(members.slice(0, 6), largeId);
    expect(largeIds.every((id) => id !== null)).toBe(true);
    expect(await poolFor(startAt)).toMatchObject({ capacity: 6, bookedCount: 6 });

    // The small class has two nominal free seats, but the shared pool is full.
    const blocked = await book(members[6]!, smallId);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('SESSION_FULL');

    const join = await request(app)
      .post(`/api/sessions/${smallId}/waitlist`)
      .set(writeHeaders(members[6]!));
    expect(join.status).toBe(201);

    // Cancelling in the sibling class frees a pool seat; promoting into the
    // small class must respect it instead of the small class's own counter.
    const cancelLarge = await cancel(members[0]!, largeIds[0]!);
    expect(cancelLarge.status).toBe(204);
    expect(await poolFor(startAt)).toMatchObject({ capacity: 6, bookedCount: 5 });

    await promoteNextWaiter({
      tenantId: new Types.ObjectId(TENANT_A),
      sessionId: new Types.ObjectId(smallId),
      passService: createPassService(),
      notification: noopNotificationPort,
    });

    const promoted = await BookingModel.findOne({
      sessionId: smallId,
      userId: members[6]!.actor.userId,
      status: 'booked',
    }).lean();
    expect(promoted).not.toBeNull();
    expect((await ScheduledSessionModel.findById(smallId).lean())?.bookedCount).toBe(1);
    expect(await poolFor(startAt)).toMatchObject({ capacity: 6, bookedCount: 6 });
  });

  it('keeps a single-session slot identical to the per-session view', async () => {
    const activityId = await seedActivity(TENANT_A);
    const sessionId = await seedSession(TENANT_A, activityId, { capacity: 3 });
    const members = await Promise.all(
      Array.from({ length: 4 }, (_, index) => makeMember(`single-${index}`)),
    );

    const ids = await bookIds(members.slice(0, 3), sessionId);
    expect(ids.every((id) => id !== null)).toBe(true);

    const overflow = await book(members[3]!, sessionId);
    expect(overflow.status).toBe(409);
    expect(overflow.body.error.code).toBe('SESSION_FULL');

    const stored = await ScheduledSessionModel.findById(sessionId).lean();
    expect(stored?.bookedCount).toBe(3);
    expect(stored?.capacity).toBe(3);

    const detail = await request(app)
      .get(`/api/sessions/${sessionId}`)
      .set(readHeaders(members[0]!));
    expect(detail.status).toBe(200);
    expect(detail.body.session).toMatchObject({
      bookedCount: 3,
      capacity: 3,
      availableSpots: 0,
    });
  });

  it('never oversells the pool under concurrent bookings', async () => {
    const { startAt, largeId, smallId } = await seedPair();
    const members = await Promise.all(
      Array.from({ length: 12 }, (_, index) => makeMember(`race-${index}`)),
    );

    const responses = await Promise.all(members.map((member) => book(member, largeId)));

    const created = responses.filter((response) => response.status === 201);
    const full = responses.filter((response) => response.status === 409);

    expect(created).toHaveLength(6);
    expect(full).toHaveLength(6);
    expect(full.every((response) => response.body.error.code === 'SESSION_FULL')).toBe(true);

    expect((await ScheduledSessionModel.findById(largeId).lean())?.bookedCount).toBe(6);
    expect((await ScheduledSessionModel.findById(smallId).lean())?.bookedCount).toBe(0);
    expect(await BookingModel.countDocuments({ sessionId: largeId })).toBe(6);
    expect(await poolFor(startAt)).toMatchObject({ capacity: 6, bookedCount: 6 });
  });

  it('recomputes pool capacity when a session capacity changes or is cancelled', async () => {
    const { startAt, largeId, smallId } = await seedPair();
    await book(await makeMember('recompute'), largeId);
    expect(await poolFor(startAt)).toMatchObject({ capacity: 6, bookedCount: 1 });

    const raised = await request(app)
      .patch(`/api/sessions/${largeId}`)
      .set(writeHeaders(adminA))
      .send({ capacity: 5 });
    expect(raised.status).toBe(200);
    expect(await poolFor(startAt)).toMatchObject({ capacity: 7, bookedCount: 1 });

    const cancelled = await request(app)
      .delete(`/api/sessions/${smallId}`)
      .set(writeHeaders(adminA));
    expect(cancelled.status).toBe(204);

    // The cancelled session no longer contributes capacity; the surviving
    // session keeps the one seat already claimed.
    expect(await poolFor(startAt)).toMatchObject({ capacity: 5, bookedCount: 1 });
  });
});
