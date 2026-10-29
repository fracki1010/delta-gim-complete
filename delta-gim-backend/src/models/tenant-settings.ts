import { Schema, model, type Types } from 'mongoose';

/**
 * Tenant-wide display settings surfaced to members and staff.
 *
 * A tenant has at most one settings document, so support contact details can be
 * read with a single indexed lookup and updated by an upsert. Both fields are
 * nullable: an unset number or schedule means "not configured yet", never a
 * placeholder invented by the app.
 */
export interface TenantSettings {
  tenantId: Types.ObjectId;
  whatsappNumber: string | null;
  supportHours: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const tenantSettingsSchema = new Schema<TenantSettings>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    whatsappNumber: { type: String, default: null, trim: true },
    supportHours: { type: String, default: null, trim: true },
  },
  { timestamps: true },
);

// One document per tenant; also the upsert target for the PATCH path.
tenantSettingsSchema.index({ tenantId: 1 }, { unique: true });

export const TenantSettingsModel = model<TenantSettings>('TenantSettings', tenantSettingsSchema);
