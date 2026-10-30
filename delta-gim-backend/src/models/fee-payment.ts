import { Schema, model, type Types } from 'mongoose';

/** What the money was collected for: the membership fee or a credit bundle. */
export const FEE_PAYMENT_CONCEPTS = ['cuota', 'credits'] as const;

export type FeePaymentConcept = (typeof FEE_PAYMENT_CONCEPTS)[number];

/**
 * A tenant-scoped payment collected at the desk.
 *
 * `period` is the billing month the payment covers (`YYYY-MM`), while `paidAt`
 * is the instant the money was received. `concept` tells a membership fee from
 * a credit-package sale so one append-only ledger feeds the cash register.
 * Rows are append-only: a correction is a new payment, never an edit.
 */
export interface FeePayment {
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  concept: FeePaymentConcept;
  amount: number;
  period: string;
  paidAt: Date;
  receivedBy?: Types.ObjectId | null;
  note?: string;
  createdAt: Date;
  updatedAt: Date;
}

const feePaymentSchema = new Schema<FeePayment>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    concept: {
      type: String,
      enum: [...FEE_PAYMENT_CONCEPTS],
      required: true,
      default: 'cuota',
    },
    amount: { type: Number, required: true, min: 0 },
    period: { type: String, required: true, match: /^\d{4}-\d{2}$/ },
    paidAt: { type: Date, required: true, default: Date.now },
    receivedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    note: { type: String, trim: true },
  },
  { timestamps: true },
);

// Cash register: every payment of a tenant in a date window, newest first.
feePaymentSchema.index({ tenantId: 1, paidAt: -1 });
// Member history: one member's payments, newest first.
feePaymentSchema.index({ tenantId: 1, userId: 1, paidAt: -1 });

export const FeePaymentModel = model<FeePayment>('FeePayment', feePaymentSchema);
