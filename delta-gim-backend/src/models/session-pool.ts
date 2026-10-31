import { Schema, model, type Types } from 'mongoose';

/**
 * Shared capacity for every session that starts and ends at the same instant.
 *
 * The nominal `capacity` of the member sessions is planning/display data; this
 * document holds the hard limit for the whole window. `capacity` is the sum of
 * the non-cancelled sessions sharing the slot and `bookedCount` is the number
 * of seats already claimed against that shared pool.
 */
export interface SessionPool {
  tenantId: Types.ObjectId;
  startsAt: Date;
  endsAt: Date;
  capacity: number;
  bookedCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const sessionPoolSchema = new Schema<SessionPool>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    capacity: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isInteger, message: 'capacity must be an integer' },
    },
    bookedCount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: { validator: Number.isInteger, message: 'bookedCount must be an integer' },
    },
  },
  { timestamps: true, collection: 'session_pools' },
);

// One pool per tenant and exact window; the slot identity is the window itself.
sessionPoolSchema.index({ tenantId: 1, startsAt: 1, endsAt: 1 }, { unique: true });

export const SessionPoolModel = model<SessionPool>('SessionPool', sessionPoolSchema);
