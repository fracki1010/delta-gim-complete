import { Types, type HydratedDocument } from 'mongoose';

import type { GoogleIdentity } from '../../auth/google-token-verifier.js';
import { assertVerifiedEmail } from '../../auth/google-verifier.js';
import type { Role, UserStatus } from '../../auth/roles.js';
import { env } from '../../config/env.js';
import { AppError } from '../../errors/app-error.js';
import { InvitationModel } from '../../models/invitation.js';
import { UserModel, type User } from '../../models/user.js';
import { ensureMemberNumber } from '../users/member-number.js';

/** A provisioning grant derived from config, an invitation, or an invite. */
interface Grant {
  tenantId: Types.ObjectId | null;
  role: Role;
  invitationId?: Types.ObjectId;
  /** Registration invite that must be consumed before the grant is applied. */
  registrationInviteId?: Types.ObjectId;
}

export interface ProvisionResult {
  user: HydratedDocument<User>;
  status: UserStatus;
}

/**
 * Grant carried by a signed registration token. It wins over the allowlist,
 * invitation, and self-registration resolution for new and pending accounts.
 */
export interface RegistrationGrant {
  tenantId: string;
  role: Role;
  /** Persisted invite backing the signed token; consumed when the grant applies. */
  inviteId: string;
}

export interface ProvisionOptions {
  /**
   * Overrides `env.ALLOW_SELF_REGISTRATION` for a single call. Production code
   * relies on the env default; the seam keeps the disabled branch testable
   * without reloading the config singleton.
   */
  readonly allowSelfRegistration?: boolean;
  /** Signed registration-token grant; takes precedence when present. */
  readonly registrationGrant?: RegistrationGrant;
  /**
   * Atomically consume one use of the registration invite. Returns `false` when
   * the invite is exhausted or no longer live. Omitting it keeps provisioning
   * usable in tests that pass a grant directly.
   */
  readonly consumeRegistrationGrant?: (inviteId: string) => Promise<boolean>;
}

function profileOf(
  identity: GoogleIdentity,
): Pick<
  User,
  'googleId' | 'email' | 'emailVerified' | 'name' | 'avatarUrl' | 'givenName' | 'familyName'
> {
  return {
    googleId: identity.googleId,
    email: identity.email.toLowerCase(),
    emailVerified: identity.emailVerified,
    name: identity.name,
    ...(identity.givenName ? { givenName: identity.givenName } : {}),
    ...(identity.familyName ? { familyName: identity.familyName } : {}),
    ...(identity.avatarUrl ? { avatarUrl: identity.avatarUrl } : {}),
  };
}

/** Parse a configured tenant id, treating an absent value as "no tenant". */
function tenantFrom(value: string | undefined): Types.ObjectId | null {
  return value ? new Types.ObjectId(value) : null;
}

/** Tenant bootstrap super admins belong to. */
function superAdminTenantId(): Types.ObjectId | null {
  return tenantFrom(env.SUPER_ADMIN_DEFAULT_TENANT_ID);
}

/** Tenant self-registered members join; mirrors the super admin tenant by default. */
function selfRegistrationTenantId(): Types.ObjectId | null {
  return tenantFrom(env.DEFAULT_TENANT_ID) ?? superAdminTenantId();
}

/**
 * Resolve the grant for an email: the bootstrap allowlist wins, then a valid
 * pending invitation, then — when self-registration is enabled — the default
 * tenant as an active member. Expired invitations are ignored even if the TTL
 * sweep has not removed them yet.
 */
async function resolveGrant(email: string, allowSelfRegistration: boolean): Promise<Grant | null> {
  if (env.SUPER_ADMIN_EMAILS.includes(email)) {
    return { tenantId: superAdminTenantId(), role: 'super_admin' };
  }

  const invitation = await InvitationModel.findOne({
    email,
    status: 'pending',
    expiresAt: { $gt: new Date() },
  });

  if (invitation) {
    return {
      tenantId: invitation.tenantId,
      role: invitation.role,
      invitationId: invitation._id,
    };
  }

  if (!allowSelfRegistration) return null;

  const tenantId = selfRegistrationTenantId();
  if (!tenantId) return null;

  return { tenantId, role: 'member' };
}

/** Convert a verified registration-token grant into an internal grant. */
function grantFromRegistration(value: RegistrationGrant): Grant {
  if (!Types.ObjectId.isValid(value.tenantId) || !Types.ObjectId.isValid(value.inviteId)) {
    throw new AppError(400, 'REGISTRATION_TOKEN_INVALID', 'Token de registro no válido');
  }

  return {
    tenantId: new Types.ObjectId(value.tenantId),
    role: value.role,
    registrationInviteId: new Types.ObjectId(value.inviteId),
  };
}

/**
 * Consume the invite before any user write. The pre-check already validated the
 * invite, so the atomic increment only fails on a concurrent exhaust/revoke;
 * treating that as an invalid token keeps the `maxUses` bound hard.
 */
async function reserveRegistrationInvite(
  grant: Grant,
  consume: ProvisionOptions['consumeRegistrationGrant'],
): Promise<void> {
  if (!grant.registrationInviteId || !consume) return;

  const consumed = await consume(String(grant.registrationInviteId));
  if (!consumed) {
    throw new AppError(400, 'REGISTRATION_TOKEN_INVALID', 'Token de registro no válido o revocado');
  }
}

async function acceptInvitation(grant: Grant): Promise<void> {
  if (!grant.invitationId) return;
  await InvitationModel.updateOne(
    { _id: grant.invitationId, status: 'pending' },
    { $set: { status: 'accepted' } },
  );
}

/**
 * Provision a verified Google identity into a user record.
 *
 * Lookup is by `googleId` or `email` so a pending record created earlier is
 * reused. Existing active users have their profile refreshed; disabled users
 * are rejected; pending users retry allowlist/invitation resolution. New users
 * are `super_admin` when allowlisted, `active` when invited or self-registered,
 * and `pending` with no tenant or roles otherwise.
 */
export async function provisionUser(
  identity: GoogleIdentity,
  options: ProvisionOptions = {},
): Promise<ProvisionResult> {
  // Defense in depth: even a direct call cannot grant anything to an identity
  // whose email Google has not verified.
  assertVerifiedEmail(identity);

  const email = identity.email.toLowerCase();
  const profile = profileOf(identity);
  const now = new Date();
  const allowSelfRegistration = options.allowSelfRegistration ?? env.ALLOW_SELF_REGISTRATION;
  const registrationGrant = options.registrationGrant
    ? grantFromRegistration(options.registrationGrant)
    : undefined;

  const existing = await UserModel.findOne({
    $or: [{ googleId: identity.googleId }, { email }],
  });

  if (existing) {
    if (existing.status === 'disabled') {
      throw new AppError(403, 'ACCOUNT_DISABLED', 'La cuenta está deshabilitada');
    }

    existing.set(profile);

    if (existing.status === 'active') {
      existing.set({ lastLoginAt: now });
      await existing.save();
      await ensureMemberNumber(existing);
      return { user: existing, status: 'active' };
    }

    const grant = registrationGrant ?? (await resolveGrant(email, allowSelfRegistration));
    if (!grant) {
      await existing.save();
      return { user: existing, status: 'pending' };
    }

    await reserveRegistrationInvite(grant, options.consumeRegistrationGrant);

    existing.set({
      tenantId: grant.tenantId,
      roles: [grant.role],
      status: 'active',
      lastLoginAt: now,
    });
    await existing.save();
    await ensureMemberNumber(existing);
    await acceptInvitation(grant);

    return { user: existing, status: 'active' };
  }

  const grant = registrationGrant ?? (await resolveGrant(email, allowSelfRegistration));

  if (!grant) {
    const pending = await UserModel.create({ ...profile, status: 'pending', roles: [] });
    return { user: pending, status: 'pending' };
  }

  await reserveRegistrationInvite(grant, options.consumeRegistrationGrant);

  const user = await UserModel.create({
    ...profile,
    tenantId: grant.tenantId,
    roles: [grant.role],
    status: 'active',
    lastLoginAt: now,
  });
  await ensureMemberNumber(user);
  await acceptInvitation(grant);

  return { user, status: 'active' };
}
