import type { Types } from 'mongoose';

import { AppError } from '../../errors/app-error.js';
import type { CreditKind } from '../../models/pass.js';
import type { ConsumedCredit, PassService } from '../passes/passes.service.js';
import type { ActivityPricing } from './credit-cost.js';

/** Domain codes that mean a concrete credit family ran out of usable credits. */
export const NO_CREDIT_CODES: ReadonlySet<string> = new Set([
  'NO_ACTIVE_PASS',
  'PASS_EXPIRED',
  'INSUFFICIENT_CREDITS',
  'CREDIT_KIND_UNAVAILABLE',
]);

export function isNoCreditError(error: unknown): error is AppError {
  return error instanceof AppError && NO_CREDIT_CODES.has(error.code);
}

/** A credit taken from a concrete pass, with the amount and family spent. */
export interface ChargeResult {
  credit: ConsumedCredit;
  cost: number;
  kind: CreditKind;
}

export interface ChargeActivityInput {
  passService: PassService;
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  pricing: ActivityPricing;
  now: Date;
}

/**
 * Charge one seat according to the activity's credit family.
 *
 * Group classes spend general credits only — a personal balance is never
 * eligible. Personalized classes prefer a personal pass (one credit, or the
 * activity override) and fall back to `generalCreditsForPersonal` general
 * credits when no usable personal pass is available. If neither family can pay,
 * the final general attempt surfaces the precise reason (`NO_ACTIVE_PASS`,
 * `PASS_EXPIRED`, `INSUFFICIENT_CREDITS`, or `CREDIT_KIND_UNAVAILABLE`). The
 * pass service's atomic update keeps every attempt race-safe.
 */
export async function chargeActivity(input: ChargeActivityInput): Promise<ChargeResult> {
  const { passService, tenantId, userId, pricing, now } = input;
  const tenant = String(tenantId);
  const user = String(userId);

  if (pricing.creditKind === 'general') {
    const cost = pricing.creditCost ?? pricing.creditsPerClass;
    const credit = await passService.consumeCredit(tenant, user, now, cost, 'general');
    return { credit, cost, kind: 'general' };
  }

  // Personalized: a personal bundle always wins when it can pay for the seat.
  // An activity without its own cost falls back to the tenant class rate, not
  // to a hardcoded single credit.
  const personalCost = pricing.creditCost ?? pricing.creditsPerClass;
  try {
    const credit = await passService.consumeCredit(tenant, user, now, personalCost, 'personal');
    return { credit, cost: personalCost, kind: 'personal' };
  } catch (error) {
    // An empty or expired personal family is a normal signal to try general.
    if (!isNoCreditError(error)) throw error;
  }

  const generalCost = pricing.generalCreditsForPersonal;
  const credit = await passService.consumeCredit(tenant, user, now, generalCost, 'general');
  return { credit, cost: generalCost, kind: 'general' };
}
