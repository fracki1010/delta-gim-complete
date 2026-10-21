import { Schema, model, type Types } from 'mongoose';

/**
 * A server-side refresh session.
 *
 * Only the SHA-256 hash of the raw token is stored. Tokens in one rotation
 * family share `familyId` so reuse detection can revoke the whole family.
 * Records are removed automatically once `expiresAt` passes.
 */
export interface RefreshToken {
  userId: Types.ObjectId;
  tenantId?: Types.ObjectId | null;
  tokenHash: string;
  familyId: string;
  expiresAt: Date;
  revokedAt?: Date | null;
  revokedReason?: string;
  userAgent?: string;
}

const refreshTokenSchema = new Schema<RefreshToken>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', default: null },
    tokenHash: { type: String, required: true, unique: true },
    familyId: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    revokedReason: { type: String, trim: true },
    userAgent: { type: String, trim: true },
  },
  { timestamps: true },
);

refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RefreshTokenModel = model<RefreshToken>('RefreshToken', refreshTokenSchema);
