import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { GoogleIdentity } from '../../src/auth/google-token-verifier.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { InvitationModel } from '../../src/models/invitation.js';
import { TenantCounterModel } from '../../src/models/tenant-counter.js';
import { UserModel } from '../../src/models/user.js';
import { provisionUser } from '../../src/modules/auth/provisioning.service.js';

const TENANT_A = '64b7f0c2f1a2b3c4d5e6f701';
const TENANT_B = '64b7f0c2f1a2b3c4d5e6f702';

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
  await Promise.all([UserModel.init(), TenantCounterModel.init()]);
});

afterAll(async () => {
  await disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([
    UserModel.deleteMany({}),
    InvitationModel.deleteMany({}),
    TenantCounterModel.deleteMany({}),
  ]);
});

async function invite(email: string, tenantId: string, role: 'member' | 'coach'): Promise<void> {
  await InvitationModel.create({
    email,
    tenantId: new Types.ObjectId(tenantId),
    role,
    status: 'pending',
    expiresAt: new Date(Date.now() + 86_400_000),
  });
}

function identity(googleId: string, email: string): GoogleIdentity {
  return { googleId, email, emailVerified: true, name: email.split('@')[0] ?? email };
}

describe('member number allocation', () => {
  it('is sequential per tenant and independent across tenants', async () => {
    await Promise.all([
      invite('a1@tenant-a.test', TENANT_A, 'member'),
      invite('a2@tenant-a.test', TENANT_A, 'member'),
      invite('b1@tenant-b.test', TENANT_B, 'member'),
    ]);

    const first = await provisionUser(identity('g-a1', 'a1@tenant-a.test'));
    const second = await provisionUser(identity('g-a2', 'a2@tenant-a.test'));
    const otherTenant = await provisionUser(identity('g-b1', 'b1@tenant-b.test'));

    expect(first.user.memberNumber).toBe(1);
    expect(second.user.memberNumber).toBe(2);
    expect(otherTenant.user.memberNumber).toBe(1);

    const storedA1 = await UserModel.findOne({ email: 'a1@tenant-a.test' }).lean();
    const storedB1 = await UserModel.findOne({ email: 'b1@tenant-b.test' }).lean();
    expect(storedA1?.memberNumber).toBe(1);
    expect(storedB1?.memberNumber).toBe(1);
  });

  it('assigns the number once, even when the member logs in again', async () => {
    await invite('a1@tenant-a.test', TENANT_A, 'member');

    const first = await provisionUser(identity('g-a1', 'a1@tenant-a.test'));
    const second = await provisionUser(identity('g-a1', 'a1@tenant-a.test'));

    expect(first.user.memberNumber).toBe(1);
    expect(second.user.memberNumber).toBe(1);

    const counter = await TenantCounterModel.findOne({
      tenantId: new Types.ObjectId(TENANT_A),
      key: 'memberNumber',
    }).lean();
    expect(counter?.seq).toBe(1);
  });

  it('numbers an existing active member created without one', async () => {
    await UserModel.create({
      googleId: 'g-legacy',
      email: 'legacy@tenant-a.test',
      emailVerified: true,
      name: 'Legacy Member',
      tenantId: new Types.ObjectId(TENANT_A),
      roles: ['member'],
      status: 'active',
    });

    const provisioned = await provisionUser(identity('g-legacy', 'legacy@tenant-a.test'));

    expect(provisioned.user.memberNumber).toBe(1);
    expect((await UserModel.findOne({ email: 'legacy@tenant-a.test' }).lean())?.memberNumber).toBe(
      1,
    );
  });

  it('does not number staff accounts', async () => {
    await invite('coach@tenant-a.test', TENANT_A, 'coach');

    const provisioned = await provisionUser(identity('g-coach', 'coach@tenant-a.test'));

    expect(provisioned.user.memberNumber ?? null).toBeNull();
    expect(await TenantCounterModel.countDocuments({})).toBe(0);
  });
});
