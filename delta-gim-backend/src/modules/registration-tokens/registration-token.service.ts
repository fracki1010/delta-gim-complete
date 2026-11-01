import { Types } from 'mongoose';

import {
  DEFAULT_REGISTRATION_TTL_MS,
  PERMANENT_REGISTRATION_TTL_MS,
  REGISTRATION_DAY_MS,
  hashToken,
  type TokenService,
} from '../../auth/tokens.js';
import { AppError } from '../../errors/app-error.js';
import { logger } from '../../lib/logger.js';
import {
  RegistrationInviteModel,
  type RegistrationInvite,
  type RegistrationInviteLike,
} from '../../models/registration-invite.js';
import type { RegistrationGrant } from '../auth/provisioning.service.js';
import type {
  CreateRegistrationTokenBody,
  RegistrationInviteView,
  RegistrationTokenView,
} from './registration-token.schemas.js';

export interface RegistrationTokenService {
  create(
    tenantId: string,
    actorId: string,
    input: CreateRegistrationTokenBody,
  ): Promise<RegistrationTokenView>;
  list(tenantId: string): Promise<RegistrationInviteView[]>;
  revoke(tenantId: string, id: string): Promise<void>;
  /** Verify the signed token AND its persisted invite, returning the grant. */
  verify(rawToken: string): Promise<RegistrationGrant>;
  /** Atomically consume one use of a valid invite. */
  consume(inviteId: string): Promise<boolean>;
}

function inviteNotFound(): AppError {
  return new AppError(404, 'REGISTRATION_INVITE_NOT_FOUND', 'Invitación de registro no encontrada');
}

function invalidToken(): AppError {
  return new AppError(400, 'REGISTRATION_TOKEN_INVALID', 'Token de registro no válido o revocado');
}

/** An invite may still grant access right now. */
function isActive(
  invite: Pick<RegistrationInvite, 'revokedAt' | 'expiresAt' | 'maxUses' | 'uses'>,
  now: Date,
): boolean {
  if (invite.revokedAt) return false;
  if (invite.expiresAt && invite.expiresAt.getTime() <= now.getTime()) return false;
  if (invite.maxUses !== null && invite.uses >= invite.maxUses) return false;
  return true;
}

function toInviteView(invite: RegistrationInviteLike, now: Date): RegistrationInviteView {
  return {
    id: String(invite._id),
    role: invite.role,
    createdBy: String(invite.createdBy),
    createdAt: invite.createdAt.toISOString(),
    expiresAt: invite.expiresAt ? invite.expiresAt.toISOString() : null,
    uses: invite.uses,
    maxUses: invite.maxUses,
    revokedAt: invite.revokedAt ? invite.revokedAt.toISOString() : null,
    active: isActive(invite, now),
  };
}

/**
 * Mint signed role-registration tokens backed by a persisted, revocable invite.
 *
 * The signed JWT remains the transport format so the existing link/QR flow is
 * unchanged, but it is no longer a standalone credential: registration also
 * requires a live invite row, which is what lets an admin revoke a printed QR.
 * The tenant and author come from the verified access token, never the body.
 */
export function createRegistrationTokenService(tokens: TokenService): RegistrationTokenService {
  return {
    async create(tenantId, actorId, input) {
      const ttlMs = input.permanent
        ? PERMANENT_REGISTRATION_TTL_MS
        : input.expiresInDays
          ? input.expiresInDays * REGISTRATION_DAY_MS
          : DEFAULT_REGISTRATION_TTL_MS;

      const token = await tokens.signRegistrationToken({
        tenantId,
        role: input.role,
        ttlMs,
      });

      const now = new Date();
      const expiresAt = input.permanent ? null : new Date(now.getTime() + ttlMs);

      await RegistrationInviteModel.create({
        tenantId: new Types.ObjectId(tenantId),
        role: input.role,
        tokenHash: hashToken(token),
        createdBy: new Types.ObjectId(actorId),
        expiresAt,
        maxUses: null,
        uses: 0,
        revokedAt: null,
      });

      return {
        token,
        // A permanent invite keeps a far-future JWT `exp` but advertises no
        // expiry date, so the UI shows "Nunca vence" instead of a countdown.
        expiresAt: expiresAt ? expiresAt.toISOString() : null,
        role: input.role,
      };
    },

    async list(tenantId) {
      const invites = await RegistrationInviteModel.find({
        tenantId: new Types.ObjectId(tenantId),
      })
        .sort({ createdAt: -1, _id: -1 })
        .lean();

      const now = new Date();
      return invites.map((invite) => toInviteView(invite as RegistrationInviteLike, now));
    },

    async revoke(tenantId, id) {
      const revoked = await RegistrationInviteModel.findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(tenantId) },
        { $set: { revokedAt: new Date() } },
        { returnDocument: 'after' },
      ).lean();

      if (!revoked) throw inviteNotFound();
    },

    async verify(rawToken) {
      // The signature and JWT expiry are checked first; a forged or stale token
      // never reaches the invite lookup.
      const claims = await tokens.verifyRegistrationToken(rawToken);
      const invite = await RegistrationInviteModel.findOne({
        tokenHash: hashToken(rawToken),
        tenantId: new Types.ObjectId(claims.tenantId),
      }).lean();

      if (!invite) throw invalidToken();

      const stored = invite as RegistrationInviteLike;
      if (!isActive(stored, new Date()) || stored.role !== claims.role) {
        throw invalidToken();
      }

      return {
        tenantId: String(stored.tenantId),
        role: stored.role,
        inviteId: String(stored._id),
      };
    },

    async consume(inviteId) {
      const now = new Date();
      const consumed = await RegistrationInviteModel.findOneAndUpdate(
        {
          _id: new Types.ObjectId(inviteId),
          revokedAt: null,
          $and: [
            { $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] },
            { $or: [{ maxUses: null }, { $expr: { $lt: ['$uses', '$maxUses'] } }] },
          ],
        },
        { $inc: { uses: 1 } },
        { returnDocument: 'after' },
      ).lean();

      if (!consumed) {
        // Only a concurrent exhaust/revoke/expiry can land here after a
        // successful pre-check; log it so an operator can see the race.
        logger.warn({ inviteId }, 'Registration invite was no longer consumable');
        return false;
      }

      return true;
    },
  };
}
