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

        if (reused) {
          // A revoked token came back: treat it as theft and revoke the family.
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

        throw new AppError(401, 'REFRESH_INVALID', 'Token de actualización no válido');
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
