import { Schema, model, type Types } from 'mongoose';

/** A membership is either in force or explicitly called off. */
export const MEMBERSHIP_STATUSES = ['active', 'cancelled'] as const;

export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

/**
 * A tenant-scoped period plan that lets a member book unlimited classes while
 * it is active.
 *
 * Unlike a credit pass, a membership carries no balance: coverage is derived
 * from `status: 'active'` plus the `[startsAt, endsAt]` window evaluated at
 * booking time. Expiry is evaluated by the reads (never a TTL index) so the
 * period history stays auditable.
 */
export interface Membership {
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  /** Plan label chosen by the operator; `monthly` is the default. */
  plan: string;
  status: MembershipStatus;
  startsAt: Date;
  endsAt: Date;
  /** Actor that granted the plan; `null` when unknown. */
  grantedBy?: Types.ObjectId | null;
  note?: string;
  createdAt: Date;
  updatedAt: Date;
}

const membershipSchema = new Schema<Membership>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    plan: { type: String, required: true, default: 'monthly', trim: true },
    status: { type: String, enum: [...MEMBERSHIP_STATUSES], required: true, default: 'active' },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    grantedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    note: { type: String, trim: true },
  },
  { timestamps: true },
);

// Active-plan lookup: `(tenantId, userId, endsAt)` filters the live window.
membershipSchema.index({ tenantId: 1, userId: 1, endsAt: 1 });
// Plan history and status-scoped reads.
membershipSchema.index({ tenantId: 1, userId: 1, status: 1 });

export const MembershipModel = model<Membership>('Membership', membershipSchema);
