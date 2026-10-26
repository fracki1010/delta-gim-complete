import type { Types } from 'mongoose';
import { z } from 'zod';

import type { Role } from '../../auth/roles.js';
import type { InvitationStatus } from '../../models/invitation.js';

/**
 * Roles a tenant admin may grant. `super_admin` is intentionally excluded:
 * it is a bootstrap/elevated role and cannot be handed out by tenants.
 */
export const INVITABLE_ROLES = ['member', 'reception', 'coach', 'admin'] as const;

export type InvitableRole = (typeof INVITABLE_ROLES)[number];

export const createInvitationBody = z.object({
  email: z.email().transform((value) => value.toLowerCase()),
  name: z.string().trim().min(1).max(80).optional(),
  role: z.enum(INVITABLE_ROLES),
  expiresInDays: z.coerce.number().int().min(1).max(365).optional(),
});

export type CreateInvitationBody = z.infer<typeof createInvitationBody>;

export const invitationIdParams = z.object({
  id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'debe ser un ObjectId de Mongo'),
});

/** Public invitation shape. `tenantId` is always the token-derived tenant. */
export interface InvitationView {
  id: string;
  email: string;
  name?: string;
  tenantId: string;
  role: Role;
  status: InvitationStatus;
  expiresAt: string;
}

export interface InvitationLike {
  _id: Types.ObjectId;
  email: string;
  name?: string;
  tenantId: Types.ObjectId;
  role: Role;
  status: InvitationStatus;
  expiresAt: Date;
}

export function toInvitationView(invitation: InvitationLike): InvitationView {
  return {
    id: String(invitation._id),
    email: invitation.email,
    ...(invitation.name ? { name: invitation.name } : {}),
    tenantId: String(invitation.tenantId),
    role: invitation.role,
    status: invitation.status,
    expiresAt: invitation.expiresAt.toISOString(),
  };
}
