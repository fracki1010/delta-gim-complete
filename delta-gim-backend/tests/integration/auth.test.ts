import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request, { type Response as SupertestResponse } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import type { GoogleIdentity, GoogleTokenVerifier } from '../../src/auth/google-token-verifier.js';
import { hashToken } from '../../src/auth/tokens.js';
import { allowedOrigins } from '../../src/config/env.js';
import { AppError } from '../../src/errors/app-error.js';
import { connect, disconnect } from '../../src/lib/db.js';
import { InvitationModel } from '../../src/models/invitation.js';
import { RefreshTokenModel } from '../../src/models/refresh-token.js';
import { UserModel } from '../../src/models/user.js';

const ORIGIN = allowedOrigins()[0] ?? 'http://localhost:5173';
const CROSS_ORIGIN = 'https://deltagim.web.app';
const TENANT_A = '64b7f0c2f1a2b3c4d5e6f701';
const TENANT_B = '64b7f0c2f1a2b3c4d5e6f702';

const identities: Record<string, GoogleIdentity> = {
  'admin-token': {
    googleId: 'g-admin',
    email: 'admin@example.com',
    emailVerified: true,
    name: 'Admin',
  },
  'coach-token': {
    googleId: 'g-coach',
    email: 'coach@example.com',
    emailVerified: true,
    name: 'Coach',
  },
  'member-token': {
    googleId: 'g-member',
    email: 'member@example.com',
    emailVerified: true,
    name: 'Member',
  },
  'pending-token': {
    googleId: 'g-newbie',
    email: 'newbie@example.com',
    emailVerified: true,
    name: 'Newbie',
  },
  'disabled-token': {
    googleId: 'g-disabled',
    email: 'disabled@example.com',
    emailVerified: true,
    name: 'Disabled',
  },
  'expired-token': {
    googleId: 'g-expired',
    email: 'expired@example.com',
    emailVerified: true,
    name: 'Expired',
  },
  'unverified-token': {
    googleId: 'g-unverified',
    email: 'unverified@example.com',
    emailVerified: false,
    name: 'Unverified',
  },
  'unverified-admin-token': {
    googleId: 'g-unverified-admin',
    email: 'admin@example.com',
    emailVerified: false,
    name: 'Fake Admin',
  },
};

/** Stubbed verifier: the suite never reaches Google. */
const verifier: GoogleTokenVerifier = {
  async verify(token) {
    const identity = identities[token];
    if (!identity) {
      throw new AppError(401, 'AUTH_INVALID', 'Invalid Google identity token');
    }
    return identity;
  },
};

const app = buildApp({ verifier });

interface SessionCookies {
  access: string;
  refresh: string;
  csrf: string;
}

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connect(mongo.getUri());
});

afterAll(async () => {
  await disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([
    UserModel.deleteMany({}),
    InvitationModel.deleteMany({}),
    RefreshTokenModel.deleteMany({}),
  ]);
});

function cookieValue(response: SupertestResponse, name: string): string | undefined {
  const header = response.headers['set-cookie'] as unknown as string[] | undefined;

  for (const cookie of header ?? []) {
    const [pair] = cookie.split(';');
    if (!pair) continue;
    const [key, ...value] = pair.split('=');
    if (key === name) return value.join('=');
  }

  return undefined;
}

function readSession(response: SupertestResponse): SessionCookies {
  const access = cookieValue(response, 'dg_access');
  const refresh = cookieValue(response, 'dg_refresh');
  const csrf = cookieValue(response, 'csrf_token');

  if (!access || !refresh || !csrf) {
    throw new Error('expected the response to set access, refresh, and CSRF cookies');
  }

  return { access, refresh, csrf };
}

function cookieHeader(session: Partial<SessionCookies>): string[] {
  return Object.entries({
    dg_access: session.access,
    dg_refresh: session.refresh,
    csrf_token: session.csrf,
  })
    .filter(([, value]) => Boolean(value))
    .map(([name, value]) => `${name}=${value}`);
}

function login(credential: string) {
  return request(app).post('/auth/google').set('Origin', ORIGIN).send({ credential });
}

async function loginSession(credential: string): Promise<SessionCookies> {
  const response = await login(credential);
  expect(response.status).toBe(200);
  return readSession(response);
}

function createInvitation(session: SessionCookies, email: string, role = 'coach', name?: string) {
  return request(app)
    .post('/invitations')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', session.csrf)
    .set('Cookie', cookieHeader(session))
    .send({ email, role, ...(name ? { name } : {}) });
}

function refreshRequest(session: SessionCookies, rawRefreshToken: string) {
  return request(app)
    .post('/auth/refresh')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', session.csrf)
    .set('Cookie', [`dg_refresh=${rawRefreshToken}`, `csrf_token=${session.csrf}`]);
}

/** Move a rotated token's revocation past the grace window so replay is theft. */
async function ageRotatedToken(rawRefreshToken: string): Promise<void> {
  await RefreshTokenModel.updateOne(
    { tokenHash: hashToken(rawRefreshToken) },
    { $set: { revokedAt: new Date(Date.now() - 60_000) } },
  );
}

describe('POST /auth/google', () => {
  it('issues httpOnly session cookies and returns tokens in the body', async () => {
    const response = await login('admin-token');

    expect(response.status).toBe(200);
    expect(response.body.user).toMatchObject({
      email: 'admin@example.com',
      roles: ['super_admin'],
      tenantId: TENANT_A,
      status: 'active',
    });

    const session = readSession(response);
    expect(response.body).toMatchObject({
      accessToken: session.access,
      refreshToken: session.refresh,
    });

    const raw = response.headers['set-cookie'] as unknown as string[];
    expect(raw.find((cookie) => cookie.startsWith('dg_access='))).toMatch(/HttpOnly/);
    expect(raw.find((cookie) => cookie.startsWith('dg_access='))).toMatch(/SameSite=Lax/);
    expect(raw.find((cookie) => cookie.startsWith('csrf_token='))).not.toMatch(/HttpOnly/);
  });

  it('rejects an invalid credential without issuing a session', async () => {
    const response = await login('not-a-valid-credential');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('AUTH_INVALID');
    expect(cookieValue(response, 'dg_access')).toBeUndefined();
  });

  it('provisions an invited email with its tenant and role', async () => {
    const admin = await loginSession('admin-token');
    const invited = await createInvitation(admin, 'coach@example.com', 'coach');

    expect(invited.status).toBe(201);

    const response = await login('coach-token');
    expect(response.status).toBe(200);
    expect(response.body.user).toMatchObject({
      email: 'coach@example.com',
      roles: ['coach'],
      tenantId: TENANT_A,
      status: 'active',
    });

    const invitation = await InvitationModel.findOne({ email: 'coach@example.com' }).lean();
    expect(invitation?.status).toBe('accepted');
  });

  it('creates a pending user without a session when there is no invitation', async () => {
    const response = await login('pending-token');

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('ACCOUNT_PENDING');
    expect(cookieValue(response, 'dg_access')).toBeUndefined();

    const user = await UserModel.findOne({ email: 'newbie@example.com' }).lean();
    expect(user).toMatchObject({ status: 'pending', tenantId: null });
    expect(user?.roles).toEqual([]);
  });

  it('grants access when a pending user is invited later', async () => {
    await login('pending-token');

    const admin = await loginSession('admin-token');
    await createInvitation(admin, 'newbie@example.com', 'reception');

    const response = await login('pending-token');

    expect(response.status).toBe(200);
    expect(response.body.user).toMatchObject({ roles: ['reception'], tenantId: TENANT_A });
  });

  it('ignores an expired invitation and stays pending', async () => {
    await InvitationModel.create({
      email: 'expired@example.com',
      tenantId: new Types.ObjectId(TENANT_A),
      role: 'coach',
      status: 'pending',
      expiresAt: new Date(Date.now() - 60_000),
    });

    const response = await login('expired-token');

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('ACCOUNT_PENDING');
  });

  it('rejects a disabled account without issuing a session', async () => {
    await UserModel.create({
      googleId: 'g-disabled',
      email: 'disabled@example.com',
      name: 'Disabled',
      status: 'disabled',
      roles: [],
    });

    const response = await login('disabled-token');

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('ACCOUNT_DISABLED');
    expect(cookieValue(response, 'dg_access')).toBeUndefined();
  });
});

describe('verified email requirement', () => {
  it('rejects an unverified identity even when its email is allowlisted', async () => {
    const response = await login('unverified-admin-token');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('AUTH_INVALID');
    expect(cookieValue(response, 'dg_access')).toBeUndefined();
    // The allowlist must not create anything for an unverified identity.
    expect(await UserModel.countDocuments({ email: 'admin@example.com' })).toBe(0);
  });

  it('does not consume an invitation for an unverified identity', async () => {
    const admin = await loginSession('admin-token');
    const invited = await createInvitation(admin, 'unverified@example.com', 'coach');
    expect(invited.status).toBe(201);

    const response = await login('unverified-token');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('AUTH_INVALID');
    expect(await UserModel.countDocuments({ email: 'unverified@example.com' })).toBe(0);

    const invitation = await InvitationModel.findOne({ email: 'unverified@example.com' }).lean();
    expect(invitation?.status).toBe('pending');
  });

  it('still accepts a verified identity', async () => {
    const response = await login('admin-token');

    expect(response.status).toBe(200);
    expect(response.body.user).toMatchObject({ email: 'admin@example.com' });
  });
});

describe('token-derived identity and RBAC', () => {
  it('returns the token identity on /auth/me and ignores x-tenant-id', async () => {
    const admin = await loginSession('admin-token');
    await createInvitation(admin, 'coach@example.com', 'coach');
    const coach = await loginSession('coach-token');

    const response = await request(app)
      .get('/auth/me')
      .set('Cookie', cookieHeader(coach))
      .set('x-tenant-id', TENANT_B);

    expect(response.status).toBe(200);
    expect(response.body.user).toMatchObject({
      email: 'coach@example.com',
      roles: ['coach'],
      tenantId: TENANT_A,
    });
  });

  it('requires an access cookie for /auth/me', async () => {
    const response = await request(app).get('/auth/me');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('AUTH_REQUIRED');
  });

  it('rejects a malformed access token', async () => {
    const response = await request(app).get('/auth/me').set('Cookie', ['dg_access=not-a-jwt']);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('AUTH_INVALID');
  });

  it('forbids a member from the admin-only invitation routes', async () => {
    const admin = await loginSession('admin-token');
    await createInvitation(admin, 'member@example.com', 'member');
    const member = await loginSession('member-token');

    const response = await request(app)
      .post('/invitations')
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', member.csrf)
      .set('Cookie', cookieHeader(member))
      .send({ email: 'someone@example.com', role: 'coach' });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('scopes invitation listings to the token tenant', async () => {
    const admin = await loginSession('admin-token');
    await createInvitation(admin, 'coach@example.com', 'coach');
    await InvitationModel.create({
      email: 'other@example.com',
      tenantId: new Types.ObjectId(TENANT_B),
      role: 'member',
      status: 'pending',
      expiresAt: new Date(Date.now() + 86_400_000),
    });

    const response = await request(app).get('/invitations').set('Cookie', cookieHeader(admin));

    expect(response.status).toBe(200);
    expect(response.body.invitations).toHaveLength(1);
    expect(response.body.invitations[0]).toMatchObject({
      email: 'coach@example.com',
      tenantId: TENANT_A,
    });
  });
});

describe('invitation personalization', () => {
  it('persists and returns the optional invitee name', async () => {
    const admin = await loginSession('admin-token');

    const response = await createInvitation(admin, 'coach@example.com', 'coach', '  Ana Gómez  ');

    expect(response.status).toBe(201);
    expect(response.body.invitation).toMatchObject({
      email: 'coach@example.com',
      name: 'Ana Gómez',
      role: 'coach',
      status: 'pending',
    });

    const stored = await InvitationModel.findOne({ email: 'coach@example.com' }).lean();
    expect(stored?.name).toBe('Ana Gómez');
  });

  it('creates an invitation without a name', async () => {
    const admin = await loginSession('admin-token');

    const response = await createInvitation(admin, 'coach@example.com', 'coach');

    expect(response.status).toBe(201);
    expect(response.body.invitation.email).toBe('coach@example.com');
    expect(response.body.invitation.name).toBeUndefined();
  });

  it('rejects a name longer than the allowed maximum', async () => {
    const admin = await loginSession('admin-token');

    const response = await createInvitation(admin, 'coach@example.com', 'coach', 'x'.repeat(81));

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(await InvitationModel.countDocuments({ email: 'coach@example.com' })).toBe(0);
  });
});

describe('member number claims', () => {
  it('includes the member number in the session payload and token claims', async () => {
    const admin = await loginSession('admin-token');
    await createInvitation(admin, 'member@example.com', 'member');

    const response = await login('member-token');
    expect(response.status).toBe(200);

    const memberNumber = response.body.user.memberNumber;
    expect(typeof memberNumber).toBe('number');
    expect(memberNumber).toBeGreaterThan(0);

    const session = readSession(response);
    const me = await request(app).get('/auth/me').set('Cookie', cookieHeader(session));

    expect(me.status).toBe(200);
    expect(me.body.user.memberNumber).toBe(memberNumber);
  });

  it('keeps the member number across a refresh', async () => {
    const admin = await loginSession('admin-token');
    await createInvitation(admin, 'member@example.com', 'member');

    const original = await login('member-token');
    const session = readSession(original);

    const refreshed = await refreshRequest(session, session.refresh);
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.user.memberNumber).toBe(original.body.user.memberNumber);
  });

  it('reports a null member number for staff without one', async () => {
    const admin = await loginSession('admin-token');
    await createInvitation(admin, 'coach@example.com', 'coach');

    const response = await login('coach-token');

    expect(response.status).toBe(200);
    expect(response.body.user.memberNumber).toBeNull();
  });
});

describe('refresh rotation and logout', () => {
  it('rotates the refresh token and detects reuse', async () => {
    const admin = await loginSession('admin-token');
    await createInvitation(admin, 'coach@example.com', 'coach');
    const session = await loginSession('coach-token');

    const rotated = await refreshRequest(session, session.refresh);
    expect(rotated.status).toBe(200);
    const next = readSession(rotated);
    expect(next.refresh).not.toBe(session.refresh);

    // Outside the rotation grace window a replayed token is theft again.
    await ageRotatedToken(session.refresh);

    const reused = await refreshRequest(next, session.refresh);
    expect(reused.status).toBe(401);
    expect(reused.body.error.code).toBe('REFRESH_REUSED');

    const familyRevoked = await refreshRequest(next, next.refresh);
    expect(familyRevoked.status).toBe(401);
  });

  it('issues a sibling session when two refreshes race on the same token', async () => {
    const session = await loginSession('admin-token');

    const [first, second] = await Promise.all([
      refreshRequest(session, session.refresh),
      refreshRequest(session, session.refresh),
    ]);

    // The rotation race must not be mistaken for theft: both callers succeed.
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);

    const firstSession = readSession(first);
    const secondSession = readSession(second);
    expect(firstSession.refresh).not.toBe(secondSession.refresh);

    // Both issued tokens belong to the original family.
    const issued = await RefreshTokenModel.find({
      tokenHash: { $in: [hashToken(firstSession.refresh), hashToken(secondSession.refresh)] },
    }).lean();
    expect(issued).toHaveLength(2);
    expect(new Set(issued.map((token) => token.familyId)).size).toBe(1);

    const origin = await RefreshTokenModel.findOne({
      tokenHash: hashToken(session.refresh),
    }).lean();
    if (!origin) {
      throw new Error('expected the original refresh record to exist');
    }
    expect(origin.revokedReason).toBe('rotated');
    expect(issued[0]?.familyId).toBe(origin.familyId);

    // Grace must never flag the family for reuse or leave it revoked.
    expect(await RefreshTokenModel.countDocuments({ revokedReason: 'reuse' })).toBe(0);

    // A token minted by the grace path is a live session.
    const followUp = await refreshRequest(secondSession, firstSession.refresh);
    expect(followUp.status).toBe(200);
  });

  it('revokes the family when a rotated token is replayed after the grace window', async () => {
    const session = await loginSession('admin-token');

    const rotated = await refreshRequest(session, session.refresh);
    expect(rotated.status).toBe(200);
    const next = readSession(rotated);

    const origin = await RefreshTokenModel.findOne({
      tokenHash: hashToken(session.refresh),
    }).lean();
    if (!origin) {
      throw new Error('expected the original refresh record to exist');
    }

    await ageRotatedToken(session.refresh);

    const replayed = await refreshRequest(next, session.refresh);
    expect(replayed.status).toBe(401);
    expect(replayed.body.error.code).toBe('REFRESH_REUSED');
    expect(
      await RefreshTokenModel.countDocuments({ familyId: origin.familyId, revokedAt: null }),
    ).toBe(0);
  });

  it('keeps strict reuse detection for a token revoked by logout', async () => {
    const session = await loginSession('admin-token');

    const logout = await request(app)
      .post('/auth/logout')
      .set('Origin', ORIGIN)
      .set('Cookie', [`dg_refresh=${session.refresh}`]);
    expect(logout.status).toBe(204);

    const replay = await refreshRequest(session, session.refresh);
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('REFRESH_REUSED');
    expect(await RefreshTokenModel.countDocuments({ revokedAt: null })).toBe(0);
  });

  it('rejects a refresh request without a refresh cookie', async () => {
    const session = await loginSession('admin-token');

    const response = await request(app)
      .post('/auth/refresh')
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', session.csrf)
      .set('Cookie', [`csrf_token=${session.csrf}`]);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('REFRESH_INVALID');
  });

  it('revokes the session, clears cookies, and is idempotent', async () => {
    const session = await loginSession('admin-token');

    const response = await request(app)
      .post('/auth/logout')
      .set('Origin', ORIGIN)
      .set('Cookie', [`dg_refresh=${session.refresh}`]);

    expect(response.status).toBe(204);
    expect(response.headers['set-cookie']).toBeDefined();

    const retryRefresh = await refreshRequest(session, session.refresh);
    expect(retryRefresh.status).toBe(401);

    const secondLogout = await request(app)
      .post('/auth/logout')
      .set('Origin', ORIGIN)
      .set('Cookie', [`dg_refresh=${session.refresh}`]);

    expect(secondLogout.status).toBe(204);
  });
});

describe('bearer token transport', () => {
  it('authenticates a protected route from Authorization only, without cookies', async () => {
    const session = await loginSession('admin-token');

    const response = await request(app)
      .get('/auth/me')
      .set('Authorization', `Bearer ${session.access}`);

    expect(response.status).toBe(200);
    expect(response.body.user).toMatchObject({
      email: 'admin@example.com',
      tenantId: TENANT_A,
    });
  });

  it('rotates a body refresh token and revokes the family on reuse', async () => {
    const session = await loginSession('admin-token');

    const rotated = await request(app)
      .post('/auth/refresh')
      .set('Origin', CROSS_ORIGIN)
      .set('Authorization', `Bearer ${session.access}`)
      .send({ refreshToken: session.refresh });

    expect(rotated.status).toBe(200);
    expect(rotated.body.accessToken).toBeTruthy();
    expect(rotated.body.refreshToken).toBeTruthy();
    expect(rotated.body.refreshToken).not.toBe(session.refresh);

    // Age the retired token past the grace window before replaying it.
    await ageRotatedToken(session.refresh);

    const reused = await request(app)
      .post('/auth/refresh')
      .set('Origin', CROSS_ORIGIN)
      .set('Authorization', `Bearer ${rotated.body.accessToken}`)
      .send({ refreshToken: session.refresh });

    expect(reused.status).toBe(401);
    expect(reused.body.error.code).toBe('REFRESH_REUSED');
  });

  it('logs out with a body refresh token and ends the session', async () => {
    const session = await loginSession('admin-token');

    const logout = await request(app)
      .post('/auth/logout')
      .set('Origin', CROSS_ORIGIN)
      .set('Authorization', `Bearer ${session.access}`)
      .send({ refreshToken: session.refresh });

    expect(logout.status).toBe(204);

    const retry = await request(app)
      .post('/auth/refresh')
      .set('Origin', CROSS_ORIGIN)
      .set('Authorization', `Bearer ${session.access}`)
      .send({ refreshToken: session.refresh });

    expect(retry.status).toBe(401);
  });

  it('allows a bearer mutation without a CSRF token', async () => {
    const session = await loginSession('admin-token');

    const response = await request(app)
      .post('/invitations')
      .set('Origin', CROSS_ORIGIN)
      .set('Authorization', `Bearer ${session.access}`)
      .send({ email: 'bearer@example.com', role: 'coach' });

    expect(response.status).toBe(201);
  });

  it('still rejects a disallowed origin for bearer mutations', async () => {
    const session = await loginSession('admin-token');

    const response = await request(app)
      .post('/invitations')
      .set('Origin', 'http://evil.example')
      .set('Authorization', `Bearer ${session.access}`)
      .send({ email: 'blocked@example.com', role: 'coach' });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('CSRF_INVALID');
  });

  it('echoes the allowed cross-origin in CORS responses', async () => {
    const response = await request(app).get('/health').set('Origin', CROSS_ORIGIN);

    expect(response.headers['access-control-allow-origin']).toBe(CROSS_ORIGIN);
    expect(response.headers['access-control-allow-credentials']).toBe('true');
  });
});

describe('CSRF protection', () => {
  it('blocks a state-changing request without a CSRF token', async () => {
    const admin = await loginSession('admin-token');

    const response = await request(app)
      .post('/invitations')
      .set('Origin', ORIGIN)
      .set('Cookie', cookieHeader(admin))
      .send({ email: 'blocked@example.com', role: 'coach' });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('CSRF_INVALID');
    expect(await InvitationModel.countDocuments({ email: 'blocked@example.com' })).toBe(0);
  });

  it('blocks a state-changing request from a disallowed origin', async () => {
    const admin = await loginSession('admin-token');

    const response = await request(app)
      .post('/invitations')
      .set('Origin', 'http://evil.example')
      .set('X-CSRF-Token', admin.csrf)
      .set('Cookie', cookieHeader(admin))
      .send({ email: 'blocked@example.com', role: 'coach' });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('CSRF_INVALID');
  });

  it('allows the token-exempt login endpoint with a same-origin request', async () => {
    const response = await login('admin-token');

    expect(response.status).toBe(200);
  });
});
