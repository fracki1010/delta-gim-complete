import type { CashMovementKind, PaymentMethod } from '../types';

/** Human labels for the payment channels recorded at the desk. */
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Efectivo',
  card: 'Tarjeta',
  transfer: 'Transferencia',
};

/** Human labels for manual cash-book entries. */
export const CASH_MOVEMENT_KIND_LABELS: Record<CashMovementKind, string> = {
  income: 'Ingreso',
  expense: 'Egreso',
};

/** Label a sale's channel, tolerating legacy rows without a method. */
export function paymentMethodLabel(method: PaymentMethod | undefined): string {
  return PAYMENT_METHOD_LABELS[method ?? 'cash'];
}
