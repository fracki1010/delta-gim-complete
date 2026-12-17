import type { Types } from 'mongoose';
import { z } from 'zod';

import type { BookingStatus } from '../../models/booking.js';
import { PAYMENT_METHODS } from '../../models/fee-payment.js';
import { CREDIT_KINDS, type CreditKind, type PassType } from '../../models/pass.js';

const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;
const INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

const objectId = z.string().regex(OBJECT_ID_PATTERN, 'debe ser un ObjectId de Mongo');

function isInstant(value: string): boolean {
  return INSTANT_PATTERN.test(value) && !Number.isNaN(Date.parse(value));
}

const isoInstant = z
  .string()
  .refine(isInstant, 'debe ser un instante ISO-8601 con zona horaria explícita')
  .transform((value) => new Date(value));

/** Staff list a member's passes by the member id from the path. */
export const userPassesParams = z.object({ userId: objectId });

/** Optional cap for the merged credit timeline; the service defaults to the max. */
export const passHistoryQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export type PassHistoryQuery = z.infer<typeof passHistoryQuery>;

/** One grant: a positive integer balance that expires at a concrete instant. */
export const grantPassBody = z.object({
  userId: objectId,
  // Required for admin custom grants; non-admin grants derive both from a package.
  credits: z.coerce.number().int().min(1).max(1000).optional(),
  expiresAt: isoInstant.optional(),
  /** Credit family the bundle grants; defaults to `general`. */
  creditKind: z.enum(CREDIT_KINDS).optional(),
  /** Money collected for the bundle; `0`/omitted records no sale. */
  price: z.coerce.number().min(0).optional(),
  /** Bundle label shown on the cash-register line. */
  packageName: z.string().trim().min(1).max(40).optional(),
  /** How the money was collected; defaults to cash. */
  method: z.enum(PAYMENT_METHODS).optional(),
});

export type GrantPassBody = z.infer<typeof grantPassBody>;

/** Public pass shape; ids are strings and instants are ISO-8601. */
export interface PassView {
  id: string;
  tenantId: string;
  userId: string;
  remaining: number;
  granted: number;
  type: PassType;
  creditKind: CreditKind;
  expiresAt: string;
  grantedBy: string;
  /** Whether the pass can be consumed right now. */
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Aggregate the UI needs to show a member's usable balance. */
export interface PassSummary {
  /** Total usable credits across every family; kept for backward compatibility. */
  availableCredits: number;
  /** Usable general credits (group classes). */
  generalCredits: number;
  /** Usable personal credits (personalized classes). */
  personalCredits: number;
  activePasses: number;
  /** Soonest expiry among usable passes; `null` when none are usable. */
  nextExpiresAt: string | null;
}

export interface PassLike {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  remaining: number;
  granted: number;
  type: PassType;
  /** Absent on legacy documents, which are treated as `general`. */
  creditKind?: CreditKind;
  expiresAt: Date;
  grantedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

/** The three ways a credit enters or leaves a member's balance. */
export type CreditMovementType = 'grant' | 'consume' | 'refund';

/** A bundle hand-out; `credits` is the immutable amount originally granted. */
export interface GrantMovementView {
  id: string;
  type: 'grant';
  at: string;
  credits: number;
  expiresAt: string;
  passId: string;
}

/** A booking that took one credit, or the refund that gave it back. */
export interface BookingMovementView {
  id: string;
  type: 'consume' | 'refund';
  at: string;
  /** Credits the booking took, and the amount a refund returns. */
  credits: number;
  bookingId: string;
  sessionId: string;
  activityName: string | null;
  startsAt: string | null;
  status: BookingStatus;
}

export type CreditMovementView = GrantMovementView | BookingMovementView;

export function isUsablePass(pass: PassLike, now: Date): boolean {
  return pass.remaining > 0 && pass.expiresAt.getTime() > now.getTime();
}

/** Legacy passes predate the field, so a missing kind means `general`. */
export function creditKindOf(pass: Pick<PassLike, 'creditKind'>): CreditKind {
  return pass.creditKind ?? 'general';
}

export function toPassView(pass: PassLike, now: Date = new Date()): PassView {
  return {
    id: String(pass._id),
    tenantId: String(pass.tenantId),
    userId: String(pass.userId),
    remaining: pass.remaining,
    granted: pass.granted,
    type: pass.type,
    creditKind: creditKindOf(pass),
    expiresAt: pass.expiresAt.toISOString(),
    grantedBy: String(pass.grantedBy),
    active: isUsablePass(pass, now),
    createdAt: pass.createdAt.toISOString(),
    updatedAt: pass.updatedAt.toISOString(),
  };
}

export function summarizePasses(passes: readonly PassLike[], now: Date = new Date()): PassSummary {
  let generalCredits = 0;
  let personalCredits = 0;
  let activePasses = 0;
  let nextExpiresAt: Date | null = null;

  for (const pass of passes) {
    if (!isUsablePass(pass, now)) continue;

    if (creditKindOf(pass) === 'personal') {
      personalCredits += pass.remaining;
    } else {
      generalCredits += pass.remaining;
    }
    activePasses += 1;
    if (nextExpiresAt === null || pass.expiresAt.getTime() < nextExpiresAt.getTime()) {
      nextExpiresAt = pass.expiresAt;
    }
  }

  return {
    availableCredits: generalCredits + personalCredits,
    generalCredits,
    personalCredits,
    activePasses,
    nextExpiresAt: nextExpiresAt ? nextExpiresAt.toISOString() : null,
  };
}
