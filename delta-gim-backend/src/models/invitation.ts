import { Schema, model, type Types } from 'mongoose';

import { ROLES, type Role } from '../auth/roles.js';

/** Lifecycle of an invitation. Only `pending` invitations can grant access. */
export const INVITATION_STATUSES = ['pending', 'accepted', 'revoked', 'expired'] as const;

export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

/**
 * A tenant-scoped pre-approval for an email address.
 *
 * Unique per `{tenantId, email}` and removed automatically once `expiresAt`
 * passes; provisioning also filters on `expiresAt` so a pending TTL sweep can
 * never grant stale access.
 */
export interface Invitation {
  email: string;
  /** Optional display name used to personalize the invitation card. */
  name?: string;
  tenantId: Types.ObjectId;
  role: Role;
  invitedBy?: Types.ObjectId | null;
  status: InvitationStatus;
  expiresAt: Date;
}

const invitationSchema = new Schema<Invitation>(
  {
    email: { type: String, required: true, lowercase: true, trim: true },
    name: { type: String, trim: true, maxlength: 80 },
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    role: { type: String, enum: [...ROLES], required: true },
    invitedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    status: {
      type: String,
      enum: [...INVITATION_STATUSES],
      default: 'pending',
      index: true,
    },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

invitationSchema.index({ tenantId: 1, email: 1 }, { unique: true });
invitationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const InvitationModel = model<Invitation>('Invitation', invitationSchema);
