import { Schema, model, type Types } from 'mongoose';

/** A browser push endpoint registered by one member on one device. */
export interface PushSubscription {
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  createdAt: Date;
  updatedAt: Date;
}

const pushSubscriptionSchema = new Schema<PushSubscription>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    endpoint: { type: String, required: true, trim: true },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
  },
  { timestamps: true },
);

// One row per device endpoint; re-subscribing the same device is an upsert.
pushSubscriptionSchema.index({ endpoint: 1 }, { unique: true });
pushSubscriptionSchema.index({ tenantId: 1, userId: 1 });

export const PushSubscriptionModel = model<PushSubscription>(
  'PushSubscription',
  pushSubscriptionSchema,
);
