import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Opt into self-registration before `config/env.ts` is imported. The shared
// setup file disables it so the legacy pending-account suites stay meaningful.
vi.hoisted(() => {
  process.env.ALLOW_SELF_REGISTRATION = 'true';
  // Deliberately different from SUPER_ADMIN_DEFAULT_TENANT_ID to prove the
  // member default tenant wins for self-registered identities.
  process.env.DEFAULT_TENANT_ID = '64b7f0c2f1a2b3c4d5e6f702';
});

import type { GoogleIdentity } from '../../src/auth/google-token-verifier.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { InvitationModel } from '../../src/models/invitation.js';
import { TenantCounterModel } from '../../src/models/tenant-counter.js';
import { UserModel } from '../../src/models/user.js';
import { provisionUser } from '../../src/modules/auth/provisioning.service.js';

const DEFAULT_TENANT = '64b7f0c2f1a2b3c4d5e6f702';
const SUPER_ADMIN_TENANT = '64b7f0c2f1a2b3c4d5e6f701';

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
  await Promise.all([UserModel.init(), InvitationModel.init(), TenantCounterModel.init()]);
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

function identity(googleId: string, email: string): GoogleIdentity {
  return { googleId, email, emailVerified: true, name: email.split('@')[0] ?? email };
}

describe('open Google self-registration', () => {
  it('rejects an unverified identity before self-registration grants anything', async () => {
    await expect(
      provisionUser({
        googleId: 'g-unverified',
        email: 'unverified@example.com',
        emailVerified: false,
        name: 'Unverified',
      }),
    ).rejects.toMatchObject({ status: 401, code: 'AUTH_INVALID' });

    expect(await UserModel.countDocuments({ email: 'unverified@example.com' })).toBe(0);
  });

  it('does not upgrade an existing pending user from an unverified identity', async () => {
    await UserModel.create({
      googleId: 'g-pending-unverified',
      email: 'pending-unverified@example.com',
      emailVerified: false,
      name: 'Pending',
      status: 'pending',
      roles: [],
    });

    await expect(
      provisionUser({
        googleId: 'g-pending-unverified',
        email: 'pending-unverified@example.com',
        emailVerified: false,
        name: 'Pending',
      }),
    ).rejects.toMatchObject({ status: 401, code: 'AUTH_INVALID' });

    const stored = await UserModel.findOne({ email: 'pending-unverified@example.com' }).lean();
    expect(stored).toMatchObject({ status: 'pending', roles: [] });
    expect(stored?.tenantId ?? null).toBeNull();
  });

  it('registers a brand-new identity as an active member of the default tenant', async () => {
    const result = await provisionUser(identity('g-new', 'new@example.com'));

    expect(result.status).toBe('active');
    expect(result.user.status).toBe('active');
    expect(result.user.roles).toEqual(['member']);
    expect(result.user.tenantId?.toString()).toBe(DEFAULT_TENANT);
    expect(result.user.memberNumber).toBe(1);
    expect(result.user.email).toBe('new@example.com');
    expect(result.user.name).toBe('new');

    const stored = await UserModel.findOne({ email: 'new@example.com' }).lean();
    expect(stored).toMatchObject({ status: 'active', roles: ['member'], memberNumber: 1 });
    expect(stored?.tenantId?.toString()).toBe(DEFAULT_TENANT);
  });

  it('still honours an invitation role and tenant over self-registration', async () => {
    await InvitationModel.create({
      email: 'coach@example.com',
      tenantId: new Types.ObjectId(SUPER_ADMIN_TENANT),
      role: 'coach',
      status: 'pending',
      expiresAt: new Date(Date.now() + 86_400_000),
    });

    const result = await provisionUser(identity('g-coach', 'coach@example.com'));

    expect(result.status).toBe('active');
    expect(result.user.roles).toEqual(['coach']);
    expect(result.user.tenantId?.toString()).toBe(SUPER_ADMIN_TENANT);
    expect(result.user.memberNumber ?? null).toBeNull();

    const invitation = await InvitationModel.findOne({ email: 'coach@example.com' }).lean();
    expect(invitation?.status).toBe('accepted');
  });

  it('keeps a new identity pending when self-registration is disabled', async () => {
    const result = await provisionUser(identity('g-blocked', 'blocked@example.com'), {
      allowSelfRegistration: false,
    });

    expect(result.status).toBe('pending');
    expect(result.user.status).toBe('pending');
    expect(result.user.roles).toEqual([]);
    expect(result.user.tenantId ?? null).toBeNull();
    expect(result.user.memberNumber ?? null).toBeNull();
  });

  it('activates an existing pending user as a member on the next login', async () => {
    await UserModel.create({
      googleId: 'g-late',
      email: 'late@example.com',
      emailVerified: true,
      name: 'Late',
      status: 'pending',
      roles: [],
    });

    const result = await provisionUser(identity('g-late', 'late@example.com'));

    expect(result.status).toBe('active');
    expect(result.user.status).toBe('active');
    expect(result.user.roles).toEqual(['member']);
    expect(result.user.tenantId?.toString()).toBe(DEFAULT_TENANT);
    expect(result.user.memberNumber).toBe(1);
  });

  it('keeps bootstrap super admins in their own tenant', async () => {
    const result = await provisionUser(identity('g-admin', 'admin@example.com'));

    expect(result.status).toBe('active');
    expect(result.user.roles).toEqual(['super_admin']);
    expect(result.user.tenantId?.toString()).toBe(SUPER_ADMIN_TENANT);
  });
});
