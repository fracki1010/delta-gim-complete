import { Types } from 'mongoose';

import { AppError } from '../../errors/app-error.js';
import { FeePaymentModel } from '../../models/fee-payment.js';
import { UserModel } from '../../models/user.js';
import type { CashQuery, CashRegisterView, CashSaleEntry } from './cash.schemas.js';

export interface CashService {
  getRegister(tenantId: string, query: CashQuery): Promise<CashRegisterView>;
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
 * Reads every credit-package sale collected inside the requested window,
 * enriches it with the member name from the same tenant, and totals the money.
 * The window is `[from, to)` so adjacent months never count the same sale twice.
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
      const rows = await FeePaymentModel.find({
        tenantId: tenant,
        paidAt: { $gte: from, $lt: to },
      })
        .sort({ paidAt: -1, _id: -1 })
        .select('userId amount period paidAt receivedBy note')
        .lean();

      const userIds = [...new Set(rows.map((row) => String(row.userId)))];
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

      const sales: CashSaleEntry[] = rows.map((row) => ({
        id: String(row._id),
        userId: String(row.userId),
        userName: nameById.get(String(row.userId)) ?? 'Usuario',
        amount: row.amount,
        period: row.period,
        paidAt: row.paidAt.toISOString(),
        receivedBy: row.receivedBy ? String(row.receivedBy) : null,
        note: row.note ?? null,
      }));

      const amount = sales.reduce((sum, sale) => sum + sale.amount, 0);

      return {
        from: from.toISOString(),
        to: to.toISOString(),
        sales,
        totals: { count: sales.length, amount },
      };
    },
  };
}
