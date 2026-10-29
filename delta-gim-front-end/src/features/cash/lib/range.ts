import type { CashPreset } from '../types';

/** Preset order matches the segmented control on the cash page. */
export const CASH_PRESETS: readonly CashPreset[] = ['today', 'thisMonth', 'lastMonth'];

export const CASH_PRESET_LABELS: Record<CashPreset, string> = {
  today: 'Hoy',
  thisMonth: 'Este mes',
  lastMonth: 'Mes anterior',
};

export interface ResolvedCashRange {
  readonly from: string;
  readonly to: string;
}

/** First instant of a local calendar day. */
function startOfDay(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/** First instant of a local calendar month; `offset` shifts whole months. */
function startOfMonth(now: Date, offset = 0): Date {
  return new Date(now.getFullYear(), now.getMonth() + offset, 1);
}

/**
 * Resolve a quick preset to an explicit `[from, to)` instant window. Local
 * calendar boundaries keep "Hoy" and "Este mes" aligned with the operator's
 * clock; the backend only cares that both bounds are ISO instants.
 */
export function cashRangeForPreset(preset: CashPreset, now: Date = new Date()): ResolvedCashRange {
  if (preset === 'today') {
    const from = startOfDay(now);
    const to = new Date(from);
    to.setDate(to.getDate() + 1);
    return { from: from.toISOString(), to: to.toISOString() };
  }

  if (preset === 'lastMonth') {
    return {
      from: startOfMonth(now, -1).toISOString(),
      to: startOfMonth(now).toISOString(),
    };
  }

  return {
    from: startOfMonth(now).toISOString(),
    to: startOfMonth(now, 1).toISOString(),
  };
}
