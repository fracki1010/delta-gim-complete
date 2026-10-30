/** What the money was collected for: the membership fee or a credit bundle. */
export type CashConcept = 'cuota' | 'credits';

/** One payment line in the admin cash register. */
export interface CashPaymentEntry {
  readonly id: string;
  readonly userId: string;
  readonly userName: string;
  /** What the money was collected for. */
  readonly concept: CashConcept;
  readonly amount: number;
  /** Billing month in `YYYY-MM`. */
  readonly period: string;
  readonly paidAt: string;
}

/** Aggregate of the payments inside the requested window. */
export interface CashTotals {
  readonly count: number;
  readonly amount: number;
}

/** Money collected for one concept; the ledger split the cash page can show. */
export type CashConceptTotals = Record<CashConcept, CashTotals>;

/** Admin-only register for the `[from, to)` instant window. */
export interface CashRegister {
  readonly from: string;
  readonly to: string;
  readonly payments: CashPaymentEntry[];
  readonly totals: CashTotals;
  /** Same window, split by what the money was collected for. */
  readonly byConcept?: CashConceptTotals;
}

/** Optional window bounds; the backend defaults to the current UTC month. */
export interface CashRange {
  readonly from?: string;
  readonly to?: string;
}

/** The three quick windows the cash page offers. */
export type CashPreset = 'today' | 'thisMonth' | 'lastMonth';
