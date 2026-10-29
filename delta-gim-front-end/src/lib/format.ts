/** Currency used across the staff desk and the cash register. */
const CURRENCY = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** `$ 5.000` / `$ 5.000,50`, keeping the gym's Argentine money formatting. */
export function formatCurrency(amount: number): string {
  return CURRENCY.format(amount);
}

const CALENDAR_DATE = new Intl.DateTimeFormat('es-AR', { dateStyle: 'short' });

/** `dd/mm/aaaa` for instants and calendar dates; `—` when missing or invalid. */
export function formatCalendarDate(value: string | null | undefined): string {
  if (!value) {
    return '—';
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : CALENDAR_DATE.format(date);
}

const MONTH_PERIOD = new Intl.DateTimeFormat('es-AR', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** `2026-10` → `oct 2026`; unknown periods fall back to the raw value. */
export function formatMonthPeriod(period: string): string {
  const [year, month] = period.split('-').map(Number);
  if (!year || !month) {
    return period;
  }
  return MONTH_PERIOD.format(new Date(Date.UTC(year, month - 1, 1)));
}
