import { z } from 'zod';

/** Phone characters a support number may contain: digits, spaces, dashes, one leading `+`. */
const WHATSAPP_ALLOWED = /^\+?[0-9][0-9 -]*$/;

/** Message shown when the number has characters that cannot form a dialable number. */
const WHATSAPP_FORMAT_MESSAGE =
  'El WhatsApp solo puede incluir números, espacios, guiones y un "+" al inicio';

/** Message shown when the digit count is outside the E.164 practical range. */
const WHATSAPP_DIGITS_MESSAGE = 'El WhatsApp debe tener entre 8 y 15 dígitos';

/** Digits are what `wa.me` needs; keep a leading `+` for a familiar display value. */
function normalizeWhatsapp(value: string): string {
  const digits = value.replace(/\D/g, '');
  return value.startsWith('+') ? `+${digits}` : digits;
}

/**
 * Optional support number. Empty strings are treated as "clear the value" so a
 * form can save a blank field without sending a special sentinel.
 */
const whatsappNumber = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
  z
    .string()
    .trim()
    .regex(WHATSAPP_ALLOWED, WHATSAPP_FORMAT_MESSAGE)
    .refine((value) => {
      const digits = value.replace(/\D/g, '');
      return digits.length >= 8 && digits.length <= 15;
    }, WHATSAPP_DIGITS_MESSAGE)
    .transform(normalizeWhatsapp)
    .nullable()
    .optional(),
);

/** Optional free-form schedule text; blank means "not configured". */
const supportHours = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
  z
    .string()
    .trim()
    .max(120, 'El horario de atención no puede superar los 120 caracteres')
    .nullable()
    .optional(),
);

/** PATCH body: every field is optional, `null` clears a value. */
export const updateSettingsBody = z.object({
  whatsappNumber,
  supportHours,
});

export interface UpdateSettingsBody {
  whatsappNumber?: string | null;
  supportHours?: string | null;
}

/** Public settings shape; `null` means the tenant has not configured it yet. */
export interface SettingsView {
  whatsappNumber: string | null;
  supportHours: string | null;
}
