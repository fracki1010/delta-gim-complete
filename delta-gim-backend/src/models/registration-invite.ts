import { Schema, model, type Types } from 'mongoose';

import { REGISTRATION_ROLES, type RegistrationRole } from '../auth/tokens.js';

/**
 * A tenant-scoped, revocable registration invite behind a signed QR/link.
 *
 * The signed JWT stays the transport format; this record is the server-side
 * authority that can revoke it, bound its use count, and list it for admins.
 * Only the SHA-256 hash of the signed token is stored, never the raw token.
 */
export interface RegistrationInvite {
  tenantId: Types.ObjectId;
  role: RegistrationRole;
  tokenHash: string;
  createdBy: Types.ObjectId;
  /** `null` means the invite never expires (permanent member link). */
  expiresAt: Date | null;
  /** `null` means unlimited successful registrations. */
  maxUses: number | null;
  uses: number;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/** A persisted invite with its Mongo id, as returned by lean reads. */
export interface RegistrationInviteLike extends RegistrationInvite {
  _id: Types.ObjectId;
}

const registrationInviteSchema = new Schema<RegistrationInvite>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    role: { type: String, enum: [...REGISTRATION_ROLES], required: true },
    tokenHash: { type: String, required: true, unique: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    expiresAt: { type: Date, default: null },
    maxUses: { type: Number, default: null, min: 1 },
    uses: { type: Number, required: true, default: 0, min: 0 },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// Admin listing: newest invites first inside one tenant. The unique token hash
// from the field definition already serves the registration probe.
registrationInviteSchema.index({ tenantId: 1, createdAt: -1 });

export const RegistrationInviteModel = model<RegistrationInvite>(
  'RegistrationInvite',
  registrationInviteSchema,
);
