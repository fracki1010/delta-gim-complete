import { Types } from 'mongoose';

import { AppError } from '../../errors/app-error.js';
import { InvitationModel } from '../../models/invitation.js';
import { createSettingsService, type SettingsService } from '../settings/settings.service.js';
import {
  toInvitationView,
  type CreateInvitationBody,
  type InvitationView,
} from './invitation.schemas.js';

const DAY_MS = 86_400_000;

const DUPLICATE_KEY = 11000;

function isDuplicateKey(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: number }).code === DUPLICATE_KEY
  );
}

export interface InvitationService {
  create(
    tenantId: string,
    actorId: string | null,
    input: CreateInvitationBody,
  ): Promise<InvitationView>;
  list(tenantId: string): Promise<InvitationView[]>;
  revoke(tenantId: string, id: string): Promise<void>;
}

/**
 * Tenant-scoped invitation service. Every query filters by the tenant derived
 * from the verified token — never by a request header or body field.
 */
export interface InvitationServiceDeps {
  settingsService?: SettingsService;
}

export function createInvitationService(deps: InvitationServiceDeps = {}): InvitationService {
  const settingsService = deps.settingsService ?? createSettingsService();
  return {
    async create(tenantId, actorId, input) {
      const tenant = new Types.ObjectId(tenantId);
      const existing = await InvitationModel.findOne({ tenantId: tenant, email: input.email });

      if (existing) {
        throw new AppError(
          409,
          'INVITATION_EXISTS',
          'Ya existe una invitación para este correo electrónico',
        );
      }

      // An explicit request value wins; otherwise the gym's configured default applies.
      const { invitationExpiryDays } = await settingsService.getSettings(tenantId);
      const expiresAt = new Date(
        Date.now() + (input.expiresInDays ?? invitationExpiryDays) * DAY_MS,
      );

      try {
        const invitation = await InvitationModel.create({
          email: input.email,
          ...(input.name ? { name: input.name } : {}),
          tenantId: tenant,
          role: input.role,
          ...(actorId ? { invitedBy: new Types.ObjectId(actorId) } : {}),
          status: 'pending',
          expiresAt,
        });

        return toInvitationView(invitation);
      } catch (error) {
        if (isDuplicateKey(error)) {
          throw new AppError(
            409,
            'INVITATION_EXISTS',
            'Ya existe una invitación para este correo electrónico',
          );
        }
        throw error;
      }
    },

    async list(tenantId) {
      const invitations = await InvitationModel.find({ tenantId: new Types.ObjectId(tenantId) })
        .sort({ createdAt: -1 })
        .lean();

      return invitations.map((invitation) => toInvitationView(invitation));
    },

    async revoke(tenantId, id) {
      const revoked = await InvitationModel.findOneAndUpdate(
        { _id: new Types.ObjectId(id), tenantId: new Types.ObjectId(tenantId) },
        { $set: { status: 'revoked' } },
        { returnDocument: 'after' },
      );

      if (!revoked) {
        throw new AppError(404, 'INVITATION_NOT_FOUND', 'Invitación no encontrada');
      }
    },
  };
}
