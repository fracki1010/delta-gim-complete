import { Schema, model, type Types } from 'mongoose';

/**
 * A tenant-scoped fee payment collected at the desk.
 *
 * `period` is the billing month the payment covers (`YYYY-MM`), while `paidAt`
 * is the instant the money was received. Rows are append-only: a correction is
 * a new payment, never an edit, so the cash register can be audited.
 */
export interface FeePayment {
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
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
