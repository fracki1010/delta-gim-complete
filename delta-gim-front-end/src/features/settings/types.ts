import type { CreditKind } from '../passes/types';

/** A sellable bundle of class credits configured by the tenant. */
export interface CreditPackage {
  name: string;
  credits: number;
  price: number;
  validityDays: number;
  /** Credit family the bundle grants; mirrors the pass it creates. */
  kind: CreditKind;
}

/** Tenant support contact and pricing shown to members and staff. */
export interface TenantSettings {
  whatsappNumber: string | null;
  supportHours: string | null;
  /**
   * IANA zone of the gym. Agenda day keys and date-only boundaries are
   * resolved here so a late class never slides into the previous day.
   */
  timezone: string;
  /** Default credits a class costs when the activity does not override it. */
  creditsPerClass: number;
  /** General credits a personalized class costs without a personal pass. */
  generalCreditsForPersonal: number;
  /** Catalog of credit bundles the tenant sells. */
  creditPackages: CreditPackage[];
  /** Minutes after a class ends during which attendance stays open. */
  checkInGraceMinutes: number;
  /** Minutes before a class starts after which members can no longer book. */
  bookingCutoffMinutes: number;
  /** Days ahead a member can book; null means no limit. */
  bookingWindowDays: number | null;
  /** Minutes before a class after which members cannot cancel; null means no limit. */
  memberCancelCutoffMinutes: number | null;
  memberDailyBookingLimit: number | null;
  /** Minutes before a booked class when its reminder goes out. */
  reminderLeadMinutes: number;
  /** Default validity of a new invitation, in days. */
  invitationExpiryDays: number;
}

/** Writable settings accepted by the admin form. */
export interface SettingsInput {
  whatsappNumber?: string | null;
  supportHours?: string | null;
  timezone?: string;
  creditsPerClass?: number;
  generalCreditsForPersonal?: number;
  creditPackages?: CreditPackage[];
  checkInGraceMinutes?: number;
  bookingCutoffMinutes?: number;
  memberCancelCutoffMinutes?: number | null;
  memberDailyBookingLimit?: number | null;
  bookingWindowDays?: number | null;
  reminderLeadMinutes?: number;
  invitationExpiryDays?: number;
}
