import { z } from 'zod';

import { CASH_MOVEMENT_KINDS, type CashMovementKind } from '../../models/cash-movement.js';
import type { PaymentMethod } from '../../models/fee-payment.js';

const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;
const INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

function isInstant(value: string): boolean {
  return INSTANT_PATTERN.test(value) && !Number.isNaN(Date.parse(value));
}

const isoInstant = z
  .string()
  .refine(isInstant, 'debe ser un instante ISO-8601 con zona horaria explícita')
  .transform((value) => new Date(value));

/** Optional cash-register window. Both bounds default to the current UTC month. */
export const cashQuery = z.object({
  from: isoInstant.optional(),
  to: isoInstant.optional(),
});

export type CashQuery = z.infer<typeof cashQuery>;

/** One manual income/expense line the operator adds to the register. */
export const createMovementBody = z.object({
  kind: z.enum(CASH_MOVEMENT_KINDS),
  amount: z.coerce.number().finite().min(0, 'El monto no puede ser negativo'),
  concept: z
    .string({ message: 'El concepto es obligatorio' })
    .trim()
    .min(1, 'El concepto es obligatorio')
    .max(60, 'El concepto no puede superar los 60 caracteres'),
  note: z.string().trim().max(200, 'La nota no puede superar los 200 caracteres').optional(),
  happenedAt: isoInstant.optional(),
});

export type CreateMovementBody = z.infer<typeof createMovementBody>;

export const movementParams = z.object({
  id: z.string().regex(OBJECT_ID_PATTERN, 'debe ser un ObjectId de Mongo'),
});

export type MovementParams = z.infer<typeof movementParams>;

/** One credit-package sale line in the cash register. */
export interface CashSaleEntry {
  id: string;
  userId: string;
  userName: string;
  amount: number;
  period: string;
  paidAt: string;
  /** Channel that collected the money; legacy rows default to cash. */
  method: PaymentMethod;
  /** Actor that collected the money; `null` when unknown. */
  receivedBy: string | null;
  note: string | null;
}

/** One manual income/expense line in the cash register. */
export interface CashMovementEntry {
  id: string;
  kind: CashMovementKind;
  amount: number;
  concept: string;
  note: string | null;
  happenedAt: string;
  createdBy: string | null;
}

/** Sales split by payment channel. */
export interface CashMethodTotals {
  cash: number;
  card: number;
  transfer: number;
}

/** Money flow across the requested window. */
export interface CashTotals {
  /** Number of credit-package sales (kept for compatibility). */
  count: number;
  /** Sum of the credit-package sales (kept for compatibility). */
  amount: number;
  /** Sum of the credit-package sales. */
  sales: number;
  /** Sum of the manual income movements. */
  income: number;
  /** Sum of the manual expense movements. */
  expense: number;
  /** `sales + income - expense`. */
  net: number;
  /** Sales split by payment channel. */
  byMethod: CashMethodTotals;
}

export interface CashRegisterView {
  from: string;
  to: string;
  sales: CashSaleEntry[];
  movements: CashMovementEntry[];
  totals: CashTotals;
}
