import { Schema, model, type Types } from 'mongoose';

/**
 * A per-tenant monotonic counter.
 *
 * Counters are stored in their own collection so sequences can be bumped with a
 * single atomic `$inc` upsert. `key` names the sequence (for example
 * `memberNumber`), which keeps room for future tenant-scoped numbering without
 * adding one collection per counter.
 */
export interface TenantCounter {
  tenantId: Types.ObjectId;
  key: string;
  seq: number;
}

const tenantCounterSchema = new Schema<TenantCounter>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    key: { type: String, required: true, trim: true },
    seq: { type: Number, required: true, default: 0, min: 0 },
  },
  { timestamps: true },
);

// One document per tenant and sequence; also the upsert target.
tenantCounterSchema.index({ tenantId: 1, key: 1 }, { unique: true });

export const TenantCounterModel = model<TenantCounter>('TenantCounter', tenantCounterSchema);
