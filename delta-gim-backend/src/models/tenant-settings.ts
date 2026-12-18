import { IANAZone } from 'luxon';
import { Schema, model, type Types } from 'mongoose';

import { CREDIT_KINDS, type CreditKind } from './pass.js';

/** Zone used to expand agenda dates when the tenant has not chosen one. */
export const DEFAULT_TENANT_TIMEZONE = 'America/Argentina/Buenos_Aires';

/**
 * A sellable bundle of class credits configured by the tenant.
 *
 * Packages are display/pricing metadata only: buying one is out of scope, but
 * the catalog tells the frontend what an operator offers. `kind` mirrors the
 * pass family the bundle grants; legacy packages read as `general`.
 */
export interface CreditPackage {
  name: string;
  credits: number;
  price: number;
  validityDays: number;
  kind: CreditKind;
}

/**
 * Tenant-wide settings surfaced to members and staff.
 *
 * A tenant has at most one settings document, so support contact details and
 * pricing can be read with a single indexed lookup and updated by an upsert.
 * Contact fields are nullable: an unset value means "not configured yet", never
 * a placeholder invented by the app. `creditsPerClass` always has a usable value
 * so booking cost resolution never has to guess.
 */
export interface TenantSettings {
  tenantId: Types.ObjectId;
  whatsappNumber: string | null;
  supportHours: string | null;
  /**
   * IANA zone of the gym. Agenda date-only bounds and day grouping are resolved
   * in this zone so a late class never slips into the previous UTC day.
   */
  timezone: string;
  /** Default credits a class costs when the activity does not override it. */
  creditsPerClass: number;
  /** General credits a personalized class costs without a personal pass. */
  generalCreditsForPersonal: number;
  /** Minutes after a session ends during which staff may still check members in. */
  checkInGraceMinutes: number;
  /** Minutes before a class starts after which members can no longer book or join its waitlist. */
  bookingCutoffMinutes: number;
  /** Days ahead a member can book; null means no limit. */
  bookingWindowDays: number | null;
  /** Minutes before a class after which a member cancel forfeits the credit; null means no cutoff. */
  memberCancelCutoffMinutes: number | null;
  /** Most classes a member may hold per gym-local day; null means no limit. */
  memberDailyBookingLimit: number | null;
  /** Minutes before a booked class when the reminder push and notice go out. */
  reminderLeadMinutes: number;
  /** Default days an invitation stays valid when the admin does not choose. */
  invitationExpiryDays: number;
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
    kind: { type: String, enum: [...CREDIT_KINDS], required: true, default: 'general' },
  },
  { _id: false },
);

const tenantSettingsSchema = new Schema<TenantSettings>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    whatsappNumber: { type: String, default: null, trim: true },
    supportHours: { type: String, default: null, trim: true },
    timezone: {
      type: String,
      default: DEFAULT_TENANT_TIMEZONE,
      trim: true,
      validate: {
        validator: (value: string) => IANAZone.isValidZone(value),
        message: 'timezone must be a valid IANA zone',
      },
    },
    creditsPerClass: {
      type: Number,
      default: 1,
      min: 1,
      validate: { validator: Number.isInteger, message: 'creditsPerClass must be an integer' },
    },
    generalCreditsForPersonal: {
      type: Number,
      default: 3,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'generalCreditsForPersonal must be an integer',
      },
    },
    checkInGraceMinutes: {
      type: Number,
      default: 60,
      min: 0,
      max: 1440,
      validate: { validator: Number.isInteger, message: 'checkInGraceMinutes must be an integer' },
    },
    bookingCutoffMinutes: {
      type: Number,
      default: 60,
      min: 0,
      max: 10080,
      validate: { validator: Number.isInteger, message: 'bookingCutoffMinutes must be an integer' },
    },
    bookingWindowDays: {
      type: Number,
      default: null,
      min: 1,
      max: 365,
      validate: {
        // null means "no limit"; mongoose runs validators on it too.
        validator: (value: number | null) => value === null || Number.isInteger(value),
        message: 'bookingWindowDays must be an integer',
      },
    },
    memberCancelCutoffMinutes: {
      type: Number,
      default: null,
      min: 0,
      max: 10080,
      validate: {
        // null means "no limit"; mongoose runs validators on it too.
        validator: (value: number | null) => value === null || Number.isInteger(value),
        message: 'memberCancelCutoffMinutes must be an integer',
      },
    },
    memberDailyBookingLimit: {
      type: Number,
      default: null,
      min: 1,
      max: 50,
      validate: {
        // null means "no limit"; mongoose runs validators on it too.
        validator: (value: number | null) => value === null || Number.isInteger(value),
        message: 'memberDailyBookingLimit must be an integer',
      },
    },
    reminderLeadMinutes: {
      type: Number,
      default: 60,
      min: 5,
      max: 1440,
      validate: { validator: Number.isInteger, message: 'reminderLeadMinutes must be an integer' },
    },
    invitationExpiryDays: {
      type: Number,
      default: 7,
      min: 1,
      max: 365,
      validate: { validator: Number.isInteger, message: 'invitationExpiryDays must be an integer' },
    },
    creditPackages: { type: [creditPackageSchema], default: [] },
  },
  { timestamps: true },
);

// One document per tenant; also the upsert target for the PATCH path.
tenantSettingsSchema.index({ tenantId: 1 }, { unique: true });

export const TenantSettingsModel = model<TenantSettings>('TenantSettings', tenantSettingsSchema);
