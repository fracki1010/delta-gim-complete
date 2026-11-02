import { randomUUID } from 'node:crypto';

import type { HydratedDocument } from 'mongoose';

import type { GoogleTokenVerifier } from '../../auth/google-token-verifier.js';
import { assertVerifiedEmail } from '../../auth/google-verifier.js';
import { highestRole, type Role } from '../../auth/roles.js';
import { hashToken, type TokenService } from '../../auth/tokens.js';
import { AppError } from '../../errors/app-error.js';
import { logger } from '../../lib/logger.js';
import { RefreshTokenModel } from '../../models/refresh-token.js';
import { UserModel, type User } from '../../models/user.js';
import type { RegistrationTokenService } from '../registration-tokens/registration-token.service.js';
import { toAuthUser, type AuthUser } from './auth.schemas.js';
import { provisionUser, type RegistrationGrant } from './provisioning.service.js';

export interface SessionResult {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
}

/**
 * Window in which a token that was just rotated may be presented again without
 * being treated as theft. A page reload can fire the bootstrap refresh and a
 * `401` retry with the same in-flight token; whichever request loses the
 * rotation race lands here within a few milliseconds.
 *
 * Tradeoff: this opens a small replay window. An attacker who steals a token
 * and replays it inside the window gets a sibling session instead of triggering
 * family revocation. 30s comfortably covers a reload race while keeping that
 * exposure bounded. Reuse of a `logout`/`reuse` token, or reuse after the
 * window, keeps the strict family-revocation behavior.
 */
export const ROTATION_GRACE_MS = 30_000;

export interface LoginInput {
  credential: string;
  /** Optional signed role-registration token from a QR/link. */
  registrationToken?: string;
  userAgent?: string;
}

export interface AuthServiceDeps {
  verifier: GoogleTokenVerifier;
  tokens: TokenService;
  /** Persisted invites backing registration tokens (revocation + use caps). */
  registrationInvites: RegistrationTokenService;
}

export interface AuthService {
  login(input: LoginInput): Promise<SessionResult>;
  refresh(rawRefreshToken: string | undefined, userAgent?: string): Promise<SessionResult>;
  logout(rawRefreshToken: string | undefined): Promise<void>;
}

/**
 * Decide whether a replayed refresh token qualifies for rotation grace.
 *
 * Only a token revoked by rotation, recently, inside a family that has never
 * been logged out or flagged for reuse, may replay. Anything else keeps strict
 * reuse detection so real theft still revokes the whole family.
 */
async function isReplayWithinGrace(reused: {
  familyId: string;
  revokedAt?: Date | null;
  revokedReason?: string;
}): Promise<boolean> {
  if (reused.revokedReason !== 'rotated' || !reused.revokedAt) {
    return false;
  }

  if (Date.now() - reused.revokedAt.getTime() > ROTATION_GRACE_MS) {
    return false;
  }

  const compromised = await RefreshTokenModel.exists({
    familyId: reused.familyId,
    revokedReason: { $in: ['reuse', 'logout'] },
  });

  return !compromised;
}

/**
 * Build the authentication service: verify → provision → issue/rotate/revoke
 * sessions. HTTP concerns (cookies, status codes) stay in the controller.
 */
export function createAuthService({
  verifier,
  tokens,
  registrationInvites,
}: AuthServiceDeps): AuthService {
  async function issueSession(
    user: HydratedDocument<User>,
    familyId: string,
    userAgent?: string,
  ): Promise<SessionResult> {
    const roles = [...user.roles] as Role[];
    const role = highestRole(roles) ?? 'member';
    const tenantId = user.tenantId ? String(user.tenantId) : null;

    const accessToken = await tokens.signAccessToken({
      userId: String(user._id),
      email: user.email,
      name: user.name,
      ...(user.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
      tenantId,
      role,
      roles,
      status: user.status,
      ...(user.memberNumber != null ? { memberNumber: user.memberNumber } : {}),
    });

    const refreshToken = await tokens.signRefreshToken({
      userId: String(user._id),
      tenantId,
      familyId,
    });

    await RefreshTokenModel.create({
      userId: user._id,
      tenantId: user.tenantId ?? null,
      tokenHash: hashToken(refreshToken),
      familyId,
      expiresAt: new Date(Date.now() + tokens.refreshTtlMs),
      ...(userAgent ? { userAgent } : {}),
    });

    return { user: toAuthUser(user), accessToken, refreshToken };
  }

  /**
   * Verify a signed registration token AND its persisted invite, then surface
   * the grant. A revoked, expired, exhausted, or unknown invite is a
   * `400 REGISTRATION_TOKEN_INVALID`, so login never silently falls back.
   */
  async function resolveRegistrationGrant(rawToken: string): Promise<RegistrationGrant> {
    return registrationInvites.verify(rawToken);
  }

  async function assertActive(
    user: HydratedDocument<User> | null,
  ): Promise<HydratedDocument<User>> {
    if (!user) {
      throw new AppError(401, 'REFRESH_INVALID', 'Token de actualización no válido');
    }
    if (user.status === 'pending') {
      throw new AppError(403, 'ACCOUNT_PENDING', 'La cuenta está pendiente de aprobación');
    }
    if (user.status === 'disabled') {
      throw new AppError(403, 'ACCOUNT_DISABLED', 'La cuenta está deshabilitada');
    }
    return user;
  }

  return {
    async login({ credential, registrationToken, userAgent }) {
      const identity = await verifier.verify(credential);

      // Gate on a verified email before any grant is resolved: an unverified
      // identity can be neither allowlisted, invited, nor self-registered.
      if (!identity.emailVerified) {
        logger.warn({ reason: 'email_unverified' }, 'Rejected Google identity: email not verified');
      }
      assertVerifiedEmail(identity);

      const registrationGrant = registrationToken
        ? await resolveRegistrationGrant(registrationToken)
        : undefined;

      const { user, status } = await provisionUser(
        identity,
        registrationGrant
          ? {
              registrationGrant,
              consumeRegistrationGrant: (inviteId) => registrationInvites.consume(inviteId),
            }
          : {},
      );

      if (status === 'pending') {
        throw new AppError(403, 'ACCOUNT_PENDING', 'La cuenta está pendiente de aprobación');
      }

      return issueSession(user, randomUUID(), userAgent);
    },

    async refresh(rawRefreshToken, userAgent) {
      if (!rawRefreshToken) {
        throw new AppError(401, 'REFRESH_INVALID', 'Token de actualización no válido');
      }

      const claims = await tokens.verifyRefreshToken(rawRefreshToken);
      const tokenHash = hashToken(rawRefreshToken);

      // Atomic rotation: only an unrevoked record can be consumed.
      const rotated = await RefreshTokenModel.findOneAndUpdate(
        { tokenHash, revokedAt: null },
        { $set: { revokedAt: new Date(), revokedReason: 'rotated' } },
        { returnDocument: 'after' },
      );

      if (!rotated) {
        const reused = await RefreshTokenModel.findOne({ tokenHash }).lean();

        if (!reused) {
          throw new AppError(401, 'REFRESH_INVALID', 'Token de actualización no válido');
        }

        if (String(reused.userId) !== claims.sub) {
          throw new AppError(401, 'REFRESH_INVALID', 'Token de actualización no válido');
        }

        if (await isReplayWithinGrace(reused)) {
          // A concurrent rotation (reload bootstrap + 401 retry) lost the race
          // by milliseconds. Mint a sibling session for the same family instead
          // of revoking it; the presented token stays revoked.
          logger.warn(
            { familyId: reused.familyId, userId: claims.sub },
            'Refresh token replayed within rotation grace; issuing a sibling session',
          );
          const user = await assertActive(await UserModel.findById(reused.userId));
          return issueSession(user, reused.familyId, userAgent);
        }

        // A revoked token came back outside the grace window, after logout, or
        // after an earlier reuse: treat it as theft and revoke the family.
        await RefreshTokenModel.updateMany(
          { familyId: reused.familyId, revokedAt: null },
          { $set: { revokedAt: new Date(), revokedReason: 'reuse' } },
        );
        throw new AppError(
          401,
          'REFRESH_REUSED',
          'Se detectó la reutilización de un token de actualización',
        );
      }

      if (String(rotated.userId) !== claims.sub) {
        throw new AppError(401, 'REFRESH_INVALID', 'Token de actualización no válido');
      }

      const user = await assertActive(await UserModel.findById(rotated.userId));

      return issueSession(user, rotated.familyId, userAgent);
    },

    async logout(rawRefreshToken) {
      if (!rawRefreshToken) return;

      await RefreshTokenModel.updateOne(
        { tokenHash: hashToken(rawRefreshToken), revokedAt: null },
        { $set: { revokedAt: new Date(), revokedReason: 'logout' } },
      );
    },
  };
}
