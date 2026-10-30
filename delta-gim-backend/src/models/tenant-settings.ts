import { Schema, model, type Types } from 'mongoose';

/**
 * A sellable bundle of class credits configured by the tenant.
 *
 * Packages are display/pricing metadata only: buying one is out of scope, but
 * the catalog tells the frontend what an operator offers.
 */
export interface CreditPackage {
  name: string;
  credits: number;
  price: number;
  validityDays: number;
}

/**
 * Tenant-wide settings surfaced to members and staff.
 *
 * A tenant has at most one settings document, so support contact details and
 * pricing can be read with a single indexed lookup and updated by an upsert.
 * Contact fields and `cuotaPrice` are nullable: an unset value means "not
 * configured yet", never a placeholder invented by the app. `creditsPerClass`
 * always has a usable value so booking cost resolution never has to guess.
 */
export interface TenantSettings {
  tenantId: Types.ObjectId;
  whatsappNumber: string | null;
  supportHours: string | null;
  /** Monthly fee a member pays when the cuota is charged; `null` when unset. */
  cuotaPrice: number | null;
  /** Default credits a class costs when the activity does not override it. */
  creditsPerClass: number;
  /** Catalog of credit bundles the tenant sells. */
  creditPackages: CreditPackage[];
  createdAt: Date;
  updatedAt: Date;
}

const creditPackageSchema = new Schema<CreditPackage>(
  {
    name: { type: String, required: true, trim: true },
    credits: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: 'credits must be an integer' },
    },
    price: { type: Number, required: true, min: 0 },
    validityDays: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: 'validityDays must be an integer' },
    },
  },
  { _id: false },
);

const tenantSettingsSchema = new Schema<TenantSettings>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    whatsappNumber: { type: String, default: null, trim: true },
    supportHours: { type: String, default: null, trim: true },
    cuotaPrice: { type: Number, default: null, min: 0 },
    creditsPerClass: {
      type: Number,
      default: 1,
      min: 1,
      validate: { validator: Number.isInteger, message: 'creditsPerClass must be an integer' },
    },
    creditPackages: { type: [creditPackageSchema], default: [] },
  },
  { timestamps: true },
);

// One document per tenant; also the upsert target for the PATCH path.
tenantSettingsSchema.index({ tenantId: 1 }, { unique: true });

export const TenantSettingsModel = model<TenantSettings>('TenantSettings', tenantSettingsSchema);
