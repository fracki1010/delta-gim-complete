import { Schema, model, type Types } from 'mongoose';

/** Manual cash-book entries: money that is not a credit-package sale. */
export const CASH_MOVEMENT_KINDS = ['income', 'expense'] as const;

export type CashMovementKind = (typeof CASH_MOVEMENT_KINDS)[number];

/**
 * A tenant-scoped manual movement in the cash register.
 *
 * Sales are derived from `FeePayment`; this collection records the operator's
 * own income and expense lines (a tip, a supplier payment, petty cash). `amount`
 * is always a positive magnitude and `kind` carries the sign.
 */
export interface CashMovement {
  tenantId: Types.ObjectId;
  kind: CashMovementKind;
  amount: number;
  concept: string;
  note?: string | null;
  happenedAt: Date;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const cashMovementSchema = new Schema<CashMovement>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    kind: { type: String, enum: CASH_MOVEMENT_KINDS, required: true },
    amount: { type: Number, required: true, min: 0 },
    concept: { type: String, required: true, trim: true, maxlength: 60 },
    note: { type: String, trim: true, default: null },
    happenedAt: { type: Date, required: true, default: Date.now },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

// Cash register: every manual movement of a tenant in a date window, newest first.
cashMovementSchema.index({ tenantId: 1, happenedAt: -1 });

export const CashMovementModel = model<CashMovement>('CashMovement', cashMovementSchema);
