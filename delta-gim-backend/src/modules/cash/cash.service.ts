import { Types } from 'mongoose';

import { AppError } from '../../errors/app-error.js';
import { CashMovementModel } from '../../models/cash-movement.js';
import { FeePaymentModel, type PaymentMethod } from '../../models/fee-payment.js';
import { UserModel } from '../../models/user.js';
import type {
  CashMovementEntry,
  CashQuery,
  CashRegisterView,
  CashSaleEntry,
  CashTotals,
  CreateMovementBody,
} from './cash.schemas.js';

export interface CashService {
  getRegister(tenantId: string, query: CashQuery): Promise<CashRegisterView>;
  createMovement(
    tenantId: string,
    createdBy: string,
    input: CreateMovementBody,
  ): Promise<CashMovementEntry>;
  deleteMovement(tenantId: string, id: string): Promise<void>;
}

/** First instant of the current UTC month. */
/** Caps the register window so one request cannot aggregate unbounded history. */
const MAX_CASH_WINDOW_MS = 366 * 24 * 60 * 60 * 1000;

function startOfMonthUtc(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** First instant of the next UTC month; the range end is exclusive. */
function startOfNextMonthUtc(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

/** Legacy sales predate the field, so a missing method counts as cash. */
function methodOf(value: PaymentMethod | undefined): PaymentMethod {
  return value ?? 'cash';
}

/**
 * Admin-only cash register.
 *
 * Merges the credit-package sales with the operator's manual movements inside
 * the requested window, enriches the sales with the member name from the same
 * tenant, and computes the net flow. The window is `[from, to)` so adjacent
 * months never count the same entry twice.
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
      if (to.getTime() - from.getTime() > MAX_CASH_WINDOW_MS) {
        throw new AppError(400, 'RANGE_TOO_LARGE', 'La ventana de caja no puede superar 366 días');
      }

      const tenant = new Types.ObjectId(tenantId);
      const [rows, movementRows] = await Promise.all([
        FeePaymentModel.find({
          tenantId: tenant,
          paidAt: { $gte: from, $lt: to },
        })
          .sort({ paidAt: -1, _id: -1 })
          .select('userId amount period paidAt method receivedBy note')
          .lean(),
        CashMovementModel.find({
          tenantId: tenant,
          happenedAt: { $gte: from, $lt: to },
        })
          .sort({ happenedAt: -1, _id: -1 })
          .select('kind amount concept note happenedAt createdBy')
          .lean(),
      ]);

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
        method: methodOf(row.method),
        receivedBy: row.receivedBy ? String(row.receivedBy) : null,
        note: row.note ?? null,
      }));

      const movements: CashMovementEntry[] = movementRows.map((row) => ({
        id: String(row._id),
        kind: row.kind,
        amount: row.amount,
        concept: row.concept,
        note: row.note ?? null,
        happenedAt: row.happenedAt.toISOString(),
        createdBy: row.createdBy ? String(row.createdBy) : null,
      }));

      const totals = summarize(sales, movements);

      return { from: from.toISOString(), to: to.toISOString(), sales, movements, totals };
    },

    async createMovement(tenantId, createdBy, input) {
      const movement = await CashMovementModel.create({
        tenantId: new Types.ObjectId(tenantId),
        kind: input.kind,
        amount: input.amount,
        concept: input.concept,
        note: input.note ?? null,
        happenedAt: input.happenedAt ?? new Date(),
        createdBy: new Types.ObjectId(createdBy),
      });

      return {
        id: String(movement._id),
        kind: movement.kind,
        amount: movement.amount,
        concept: movement.concept,
        note: movement.note ?? null,
        happenedAt: movement.happenedAt.toISOString(),
        createdBy: movement.createdBy ? String(movement.createdBy) : null,
      };
    },

    async deleteMovement(tenantId, id) {
      // The tenant filter makes a foreign id indistinguishable from a missing
      // one, so cross-tenant probes never confirm another gym's movement.
      const deleted = await CashMovementModel.findOneAndDelete({
        _id: new Types.ObjectId(id),
        tenantId: new Types.ObjectId(tenantId),
      }).lean();

      if (!deleted) {
        throw new AppError(404, 'MOVEMENT_NOT_FOUND', 'Movimiento de caja no encontrado');
      }
    },
  };
}

/** Sum the sales, split them by method, and fold in the manual movements. */
function summarize(
  sales: readonly CashSaleEntry[],
  movements: readonly CashMovementEntry[],
): CashTotals {
  const byMethod = { cash: 0, card: 0, transfer: 0 };

  for (const sale of sales) {
    byMethod[sale.method] += sale.amount;
  }

  const salesTotal = sales.reduce((sum, sale) => sum + sale.amount, 0);
  const income = movements
    .filter((movement) => movement.kind === 'income')
    .reduce((sum, movement) => sum + movement.amount, 0);
  const expense = movements
    .filter((movement) => movement.kind === 'expense')
    .reduce((sum, movement) => sum + movement.amount, 0);

  return {
    count: sales.length,
    amount: salesTotal,
    sales: salesTotal,
    income,
    expense,
    net: salesTotal + income - expense,
    byMethod,
  };
}
