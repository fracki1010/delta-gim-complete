import { Schema, model, type Types } from 'mongoose';

/** Lifecycle of a FIFO waitlist slot. */
export const WAITLIST_STATUSES = ['waiting', 'promoted', 'cancelled', 'expired'] as const;

export type WaitlistStatus = (typeof WAITLIST_STATUSES)[number];

/**
 * A tenant-scoped FIFO queue entry for a full session.
 *
 * Position is derived from `(joinedAt, _id)` and never stored, so concurrent
 * joins keep a stable order without rewriting other rows. The partial unique
 * index allows at most one `waiting` entry per session/member while keeping
 * cancelled/promoted history.
 */
export interface WaitlistEntry {
  tenantId: Types.ObjectId;
  sessionId: Types.ObjectId;
  userId: Types.ObjectId;
  status: WaitlistStatus;
  joinedAt: Date;
  promotedAt?: Date;
  cancelledAt?: Date;
  expiredAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const waitlistEntrySchema = new Schema<WaitlistEntry>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    sessionId: { type: Schema.Types.ObjectId, ref: 'ScheduledSession', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: [...WAITLIST_STATUSES], required: true, default: 'waiting' },
    joinedAt: { type: Date, required: true, default: Date.now },
    promotedAt: { type: Date },
    cancelledAt: { type: Date },
    expiredAt: { type: Date },
  },
  { timestamps: true },
);

// FIFO scans: oldest waiting entry first, with `_id` as the tiebreaker.
waitlistEntrySchema.index({ tenantId: 1, sessionId: 1, status: 1, joinedAt: 1, _id: 1 });

// Member history (newest first).
waitlistEntrySchema.index({ tenantId: 1, userId: 1, status: 1, createdAt: -1 });

// Retention sweep: terminal rows older than the policy window, across tenants.
waitlistEntrySchema.index({ status: 1, updatedAt: 1 });

// At most one active queue slot per session/member.
waitlistEntrySchema.index(
  { sessionId: 1, userId: 1 },
  { unique: true, partialFilterExpression: { status: 'waiting' } },
);

export const WaitlistEntryModel = model<WaitlistEntry>('WaitlistEntry', waitlistEntrySchema);
