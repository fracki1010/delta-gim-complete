import { Types } from 'mongoose';

import { AppError } from '../../errors/app-error.js';
import { FeePaymentModel } from '../../models/fee-payment.js';
import { UserModel } from '../../models/user.js';
import type {
  CashConceptTotals,
  CashPaymentEntry,
  CashQuery,
  CashRegisterView,
  CashTotals,
} from './cash.schemas.js';

export interface CashService {
  getRegister(tenantId: string, query: CashQuery): Promise<CashRegisterView>;
}

/** Zeroed bucket for one concept in the register split. */
function emptyTotals(): CashTotals {
  return { count: 0, amount: 0 };
}

/** First instant of the current UTC month. */
function startOfMonthUtc(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** First instant of the next UTC month; the range end is exclusive. */
function startOfNextMonthUtc(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

/**
 * Admin-only cash register.
 *
 * Reads every fee payment collected inside the requested window, enriches it
 * with the member name from the same tenant, and totals the money. The window
 * is `[from, to)` so adjacent months never count the same payment twice.
 */
export function createCashService(): CashService {
  return {
    async getRegister(tenantId, query) {
      const now = new Date();
      const from = query.from ?? startOfMonthUtc(now);
      const to = query.to ?? startOfNextMonthUtc(now);

      if (from.getTime() >= to.getTime()) {
        throw new AppError(400, 'VALIDATION_ERROR', '`from` debe ser anterior a `to`');
      }

      const tenant = new Types.ObjectId(tenantId);
      const payments = await FeePaymentModel.find({
        tenantId: tenant,
        paidAt: { $gte: from, $lt: to },
      })
        .sort({ paidAt: -1, _id: -1 })
        .select('userId concept amount period paidAt')
        .lean();

      const userIds = [...new Set(payments.map((payment) => String(payment.userId)))];
      const users =
        userIds.length > 0
          ? await UserModel.find({
              _id: { $in: userIds.map((id) => new Types.ObjectId(id)) },
              tenantId: tenant,
            })
              .select('name')
              .lean()
          : [];

      const nameById = new Map(users.map((user) => [String(user._id), user.name]));

      const entries: CashPaymentEntry[] = payments.map((payment) => ({
        id: String(payment._id),
        userId: String(payment.userId),
        userName: nameById.get(String(payment.userId)) ?? 'Usuario',
        // Rows written before the ledger split carry no concept; they are cuotas.
        concept: payment.concept ?? 'cuota',
        amount: payment.amount,
        period: payment.period,
        paidAt: payment.paidAt.toISOString(),
      }));

      const amount = entries.reduce((sum, entry) => sum + entry.amount, 0);

      const byConcept = entries.reduce<CashConceptTotals>(
        (split, entry) => {
          const bucket = split[entry.concept];
          bucket.count += 1;
          bucket.amount += entry.amount;
          return split;
        },
        { cuota: emptyTotals(), credits: emptyTotals() },
      );

      return {
        from: from.toISOString(),
        to: to.toISOString(),
        payments: entries,
        totals: { count: entries.length, amount },
        byConcept,
      };
    },
  };
}
