/** One credit-package sale line in the admin cash register. */
export interface CashSaleEntry {
  readonly id: string;
  readonly userId: string;
  readonly userName: string;
  readonly amount: number;
  /** Sale month in `YYYY-MM`. */
  readonly period: string;
  readonly paidAt: string;
  /** Actor that collected the money; `null` when unknown. */
  readonly receivedBy: string | null;
  /** Package label captured at sale time. */
  readonly note: string | null;
}

/** Aggregate of the sales inside the requested window. */
export interface CashTotals {
  readonly count: number;
  readonly amount: number;
}

/** Admin-only register for the `[from, to)` instant window. */
export interface CashRegister {
  readonly from: string;
  readonly to: string;
  readonly sales: CashSaleEntry[];
  readonly totals: CashTotals;
}

/** Optional window bounds; the backend defaults to the current UTC month. */
export interface CashRange {
  readonly from?: string;
  readonly to?: string;
}

/** The three quick windows the cash page offers. */
export type CashPreset = 'today' | 'thisMonth' | 'lastMonth';
