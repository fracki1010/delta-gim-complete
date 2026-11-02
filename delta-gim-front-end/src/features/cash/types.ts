/** Payment channels the desk can record for a credit-package sale. */
export type PaymentMethod = 'cash' | 'card' | 'transfer';

/** Selectable payment channels, in display order. */
export const PAYMENT_METHODS: readonly PaymentMethod[] = ['cash', 'card', 'transfer'];

/** Manual cash-book entry kind: money in or money out. */
export type CashMovementKind = 'income' | 'expense';

/** Selectable movement kinds, in display order. */
export const CASH_MOVEMENT_KINDS: readonly CashMovementKind[] = ['income', 'expense'];

/** One credit-package sale line in the admin cash register. */
export interface CashSaleEntry {
  readonly id: string;
  readonly userId: string;
  readonly userName: string;
  readonly amount: number;
  /** Sale month in `YYYY-MM`. */
  readonly period: string;
  readonly paidAt: string;
  /** Channel that collected the money; legacy rows default to cash. */
  readonly method: PaymentMethod;
  /** Actor that collected the money; `null` when unknown. */
  readonly receivedBy: string | null;
  /** Package label captured at sale time. */
  readonly note: string | null;
}

/** One manual income/expense line in the admin cash register. */
export interface CashMovement {
  readonly id: string;
  readonly kind: CashMovementKind;
  readonly amount: number;
  readonly concept: string;
  readonly note: string | null;
  readonly happenedAt: string;
  readonly createdBy: string | null;
}

/** Sales split by payment channel. */
export interface CashMethodTotals {
  readonly cash: number;
  readonly card: number;
  readonly transfer: number;
}

/** Money flow across the requested window. */
export interface CashTotals {
  readonly count: number;
  readonly amount: number;
  readonly sales: number;
  readonly income: number;
  readonly expense: number;
  readonly net: number;
  readonly byMethod: CashMethodTotals;
}

/** Admin-only register for the `[from, to)` instant window. */
export interface CashRegister {
  readonly from: string;
  readonly to: string;
  readonly sales: CashSaleEntry[];
  readonly movements: CashMovement[];
  readonly totals: CashTotals;
}

/** Payload for a manual income/expense line. */
export interface CreateCashMovementInput {
  readonly kind: CashMovementKind;
  readonly amount: number;
  readonly concept: string;
  readonly note?: string;
  /** ISO-8601 instant with an explicit timezone; omitted means now. */
  readonly happenedAt?: string;
}

/** Optional window bounds; the backend defaults to the current UTC month. */
export interface CashRange {
  readonly from?: string;
  readonly to?: string;
}

/** The three quick windows the cash page offers. */
export type CashPreset = 'today' | 'thisMonth' | 'lastMonth';
