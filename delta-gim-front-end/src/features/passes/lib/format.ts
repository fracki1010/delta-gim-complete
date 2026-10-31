import type { CreditKind, Pass, PassType } from '../types';

/** Spanish labels for the bundle families the backend exposes. */
export const PASS_TYPE_LABELS: Record<PassType, string> = {
  single: 'Pase individual',
  pack: 'Paquete',
};

export const PASS_TYPES: readonly PassType[] = ['single', 'pack'];

/** Spanish labels for the two credit families. */
export const CREDIT_KIND_LABELS: Record<CreditKind, string> = {
  general: 'General',
  personal: 'Personalizado',
};

export type PassStatus = 'active' | 'expired' | 'exhausted';

export const PASS_STATUS_LABELS: Record<PassStatus, string> = {
  active: 'Activo',
  expired: 'Vencido',
  exhausted: 'Agotado',
};

/** Expiry wins over exhaustion so a stale bundle reads as vencido, not agotado. */
export function passStatus(pass: Pass, now: number = Date.now()): PassStatus {
  if (Date.parse(pass.expiresAt) <= now) {
    return 'expired';
  }
  if (pass.remaining <= 0) {
    return 'exhausted';
  }
  return 'active';
}

/** `1 crédito` / `3 créditos` without repeating the plural rule at call sites. */
export function formatCredits(count: number): string {
  return `${count} ${count === 1 ? 'crédito' : 'créditos'}`;
}

/** Remaining balance against the original grant, e.g. `3 de 5 créditos`. */
export function formatPassBalance(pass: Pass): string {
  return `${pass.remaining} de ${formatCredits(pass.granted)}`;
}

/** Short Spanish instant for expiry rows. */
export function formatPassInstant(iso: string): string {
  return new Intl.DateTimeFormat('es-AR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** `datetime-local` value for the operator's local clock. */
export function toDateTimeLocal(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

/** Default grant expiry: 30 days from now, already in `datetime-local` form. */
export function defaultExpiryValue(days = 30): string {
  return toDateTimeLocal(new Date(Date.now() + days * 24 * 60 * 60 * 1000));
}

/**
 * Convert a `datetime-local` value to an explicit ISO instant. The backend
 * rejects values without a timezone, so an invalid or empty input returns null.
 */
export function toIsoInstant(value: string): string | null {
  if (value.trim().length === 0) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
