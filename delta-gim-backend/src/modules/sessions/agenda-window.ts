import { DateTime, IANAZone } from 'luxon';
import type { Types } from 'mongoose';

import { DEFAULT_TENANT_TIMEZONE, TenantSettingsModel } from '../../models/tenant-settings.js';

const DAY_MS = 86_400_000;

/**
 * One validated agenda boundary.
 *
 * A date-only key (`YYYY-MM-DD`) is a calendar day of the gym, so it must be
 * expanded in the tenant zone. A full ISO instant is already an absolute point
 * in time and is used verbatim.
 */
export type AgendaBoundary = { readonly dateKey: string } | { readonly instant: Date };

export interface AgendaWindow {
  /** First instant included by the range. */
  start: Date;
  /** Last instant included; for a date-only `to` it is the end of that day. */
  end: Date;
  /** First instant excluded, so `[start, endExclusive)` covers the whole range. */
  endExclusive: Date;
  /** Calendar days the window spans, counted in the gym zone. */
  days: number;
}

/** The tenant's IANA zone, falling back to the gym default when unset or invalid. */
export async function resolveTenantTimeZone(tenantId: Types.ObjectId): Promise<string> {
  const settings = await TenantSettingsModel.findOne({ tenantId }).select('timezone').lean();
  const stored = settings?.timezone;
  return stored && IANAZone.isValidZone(stored) ? stored : DEFAULT_TENANT_TIMEZONE;
}

function startOfDay(boundary: AgendaBoundary, zone: string): DateTime {
  return 'dateKey' in boundary
    ? DateTime.fromISO(boundary.dateKey, { zone }).startOf('day')
    : DateTime.fromJSDate(boundary.instant).setZone(zone);
}

/**
 * Expand validated boundaries into the concrete window used by Mongo.
 *
 * `from` on a date-only key becomes 00:00 local and `to` becomes 23:59:59.999
 * local, so a 21:00 class of the selected day stays inside its own day even in
 * a UTC-3 gym. The returned `days` count drives the 92-day guard and is derived
 * from local calendar dates, which keeps it stable across DST transitions.
 */
export function expandAgendaWindow(
  from: AgendaBoundary,
  to: AgendaBoundary,
  zone: string,
): AgendaWindow {
  const start = startOfDay(from, zone);
  const end =
    'dateKey' in to
      ? DateTime.fromISO(to.dateKey, { zone }).endOf('day')
      : DateTime.fromJSDate(to.instant).setZone(zone);
  const endExclusive =
    'dateKey' in to
      ? DateTime.fromISO(to.dateKey, { zone }).plus({ days: 1 }).startOf('day')
      : DateTime.fromJSDate(to.instant).plus({ milliseconds: 1 });

  return {
    start: start.toJSDate(),
    end: end.toJSDate(),
    endExclusive: endExclusive.toJSDate(),
    days: calendarDaysBetween(start, end),
  };
}

/** Inclusive count of local calendar days, independent of the day length. */
function calendarDaysBetween(start: DateTime, end: DateTime): number {
  const startKey = start.toISODate();
  const endKey = end.toISODate();
  if (!startKey || !endKey) return 0;

  const toUtc = (key: string): number => {
    const [year, month, day] = key.split('-').map(Number);
    return Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1);
  };

  return Math.round((toUtc(endKey) - toUtc(startKey)) / DAY_MS) + 1;
}
