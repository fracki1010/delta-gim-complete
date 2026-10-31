import { z } from 'zod';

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

/** One credit-package sale line in the cash register. */
export interface CashSaleEntry {
  id: string;
  userId: string;
  userName: string;
  amount: number;
  period: string;
  paidAt: string;
  /** Actor that collected the money; `null` when unknown. */
  receivedBy: string | null;
  note: string | null;
}

/** Aggregate of the sales in the requested window. */
export interface CashTotals {
  count: number;
  amount: number;
}

export interface CashRegisterView {
  from: string;
  to: string;
  sales: CashSaleEntry[];
  totals: CashTotals;
}
