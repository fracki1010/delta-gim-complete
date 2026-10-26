import { Schema, model, type Types } from 'mongoose';

/** Bundle families an operator can grant; they only differ in presentation. */
export const PASS_TYPES = ['single', 'pack', 'membership'] as const;

export type PassType = (typeof PASS_TYPES)[number];

/**
 * A tenant-scoped bundle of class credits for one member.
 *
 * `granted` is the immutable total handed out and `remaining` is the live
 * balance; keeping both lets a refund restore a credit without ever exceeding
 * the original grant. A pass is usable only while `remaining > 0` and
 * `expiresAt` is in the future — expiry is evaluated by the reads, never by a
 * TTL index, so history stays auditable.
 */
export interface Pass {
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  remaining: number;
  granted: number;
  type: PassType;
  expiresAt: Date;
  grantedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const passSchema = new Schema<Pass>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    remaining: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isInteger, message: 'remaining must be an integer' },
    },
    granted: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: 'granted must be an integer' },
    },
    type: { type: String, enum: [...PASS_TYPES], required: true, default: 'pack' },
    expiresAt: { type: Date, required: true },
    grantedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

// Active-pass lookup and the member's pass history.
passSchema.index({ tenantId: 1, userId: 1, expiresAt: 1 });
passSchema.index({ tenantId: 1, userId: 1, createdAt: -1 });
// Analytics: credits granted over a date range.
passSchema.index({ tenantId: 1, createdAt: 1 });

export const PassModel = model<Pass>('Pass', passSchema);
