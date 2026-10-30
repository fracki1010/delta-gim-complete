import { z } from 'zod';

import type { FeePaymentConcept } from '../../models/fee-payment.js';

const INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

function isInstant(value: string): boolean {
  return INSTANT_PATTERN.test(value) && !Number.isNaN(Date.parse(value));
}

const isoInstant = z
  .string()
  .refine(isInstant, 'debe ser un instante ISO-8601 con zona horaria explícita')
  .transform((value) => new Date(value));

/**
 * Optional cash-register window. Both bounds default to the current UTC month
 * and the service rejects an inverted window.
 */
export const cashQuery = z.object({
  from: isoInstant.optional(),
  to: isoInstant.optional(),
});

export type CashQuery = z.infer<typeof cashQuery>;

/** One payment line in the cash register. */
export interface CashPaymentEntry {
  id: string;
  userId: string;
  userName: string;
  /** What the money was collected for. */
  concept: FeePaymentConcept;
  amount: number;
  period: string;
  paidAt: string;
}

/** Aggregate of the payments in the requested window. */
export interface CashTotals {
  count: number;
  amount: number;
}

/** Money collected for one concept; the ledger split the cash page can show. */
export type CashConceptTotals = Record<FeePaymentConcept, CashTotals>;

export interface CashRegisterView {
  from: string;
  to: string;
  payments: CashPaymentEntry[];
  totals: CashTotals;
  /** Same window, split by what the money was collected for. */
  byConcept: CashConceptTotals;
}
