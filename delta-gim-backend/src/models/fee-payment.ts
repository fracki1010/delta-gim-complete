import { Schema, model, type Types } from 'mongoose';

/** Payment channels the desk can record for a credit-package sale. */
export const PAYMENT_METHODS = ['cash', 'card', 'transfer'] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/**
 * A tenant-scoped credit-package sale collected at the desk.
 *
 * Created when reception grants a priced pass bundle. `period` is the sale
 * month (`YYYY-MM`), while `paidAt` is the instant the money was received.
 * Rows are append-only: a correction is a new sale, never an edit.
 */
export interface FeePayment {
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  amount: number;
  period: string;
  paidAt: Date;
  /** How the money was collected; legacy rows default to cash. */
  method: PaymentMethod;
  receivedBy?: Types.ObjectId | null;
  note?: string;
  createdAt: Date;
  updatedAt: Date;
}

const feePaymentSchema = new Schema<FeePayment>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    amount: { type: Number, required: true, min: 0 },
    period: { type: String, required: true, match: /^\d{4}-\d{2}$/ },
    paidAt: { type: Date, required: true, default: Date.now },
    method: { type: String, enum: PAYMENT_METHODS, required: true, default: 'cash' },
    receivedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    note: { type: String, trim: true },
  },
  { timestamps: true },
);

// Cash register: every sale of a tenant in a date window, newest first.
feePaymentSchema.index({ tenantId: 1, paidAt: -1 });
// Member history: one member's sales, newest first.
feePaymentSchema.index({ tenantId: 1, userId: 1, paidAt: -1 });

export const FeePaymentModel = model<FeePayment>('FeePayment', feePaymentSchema);
