import type { BookingStatus } from '../bookings/types';
import type { PaymentMethod } from '../cash/types';

/** Bundle families an operator can grant, mirroring the backend vocabulary. */
export type PassType = 'single' | 'pack';

/**
 * Credit families a pass can hold. Group activities spend `general` credits;
 * personalized activities prefer `personal` credits and fall back to general.
 */
export type CreditKind = 'general' | 'personal';

/** Selectable families, in display order. */
export const CREDIT_KINDS: readonly CreditKind[] = ['general', 'personal'];

/** One credit bundle owned by a member. Instants are ISO-8601 strings. */
export interface Pass {
  id: string;
  tenantId: string;
  userId: string;
  remaining: number;
  granted: number;
  type: PassType;
  creditKind: CreditKind;
  expiresAt: string;
  grantedBy: string;
  /** Whether the pass can be consumed right now (credits left and unexpired). */
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Aggregate the UI needs to show a member's usable balance. */
export interface PassSummary {
  /** Total usable credits across every family. */
  availableCredits: number;
  /** Usable general credits (group classes). */
  generalCredits: number;
  /** Usable personal credits (personalized classes). */
  personalCredits: number;
  activePasses: number;
  /** Soonest expiry among usable passes; `null` when none are usable. */
  nextExpiresAt: string | null;
}

/** A member's pass history plus the usable-balance summary. */
export interface PassesResult {
  passes: Pass[];
  summary: PassSummary;
}

/** Staff grant payload; the tenant and actor come from the verified session. */
export interface GrantPassInput {
  userId: string;
  credits: number;
  /** ISO-8601 instant with an explicit timezone. */
  expiresAt: string;
  /** Credit family the bundle grants; defaults to `general`. */
  creditKind?: CreditKind;
  /** Money collected for the bundle; omitted for a courtesy grant. */
  price?: number;
  /** Bundle label shown on the cash-register line. */
  packageName?: string;
  /** How the money was collected; defaults to cash on the backend. */
  method?: PaymentMethod;
}

/** The three ways a credit enters or leaves the member's balance. */
export type CreditMovementType = 'grant' | 'consume' | 'refund';

/** A bundle hand-out; `credits` is the amount originally granted. */
export interface GrantMovement {
  id: string;
  type: 'grant';
  at: string;
  credits: number;
  expiresAt: string;
  passId: string;
}

/** A booking that took one credit, or the refund that gave it back. */
export interface BookingMovement {
  id: string;
  type: 'consume' | 'refund';
  at: string;
  credits: number;
  bookingId: string;
  sessionId: string;
  activityName: string | null;
  startsAt: string | null;
  status: BookingStatus;
}

export type CreditMovement = GrantMovement | BookingMovement;

/** The timeline endpoint answers `{ movements }`. */
export interface CreditHistoryResult {
  movements: CreditMovement[];
}
