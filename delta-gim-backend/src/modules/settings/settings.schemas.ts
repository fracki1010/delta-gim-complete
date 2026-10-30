import { z } from 'zod';

import type { CreditPackage } from '../../models/tenant-settings.js';

/** Phone characters a support number may contain: digits, spaces, dashes, one leading `+`. */
const WHATSAPP_ALLOWED = /^\+?[0-9][0-9 -]*$/;

/** Message shown when the number has characters that cannot form a dialable number. */
const WHATSAPP_FORMAT_MESSAGE =
  'El WhatsApp solo puede incluir números, espacios, guiones y un "+" al inicio';

/** Message shown when the digit count is outside the E.164 practical range. */
const WHATSAPP_DIGITS_MESSAGE = 'El WhatsApp debe tener entre 8 y 15 dígitos';

/** Upper bound for the sellable bundle catalog; keeps the settings document small. */
export const MAX_CREDIT_PACKAGES = 20;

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

/**
 * Monthly cuota price. Blank strings clear it; `null` means "not configured".
 * A union is used instead of `z.coerce.number().nullable()` because `Number(null)`
 * is `0`, which would silently turn a cleared price into a free cuota.
 */
const cuotaPrice = z
  .preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    z.union([
      z.null(),
      z.coerce.number().finite().min(0, 'El precio de la cuota no puede ser negativo'),
    ]),
  )
  .optional();

/** Default credits per class; must be a whole number of at least one. */
const creditsPerClass = z.coerce
  .number()
  .int('Los créditos por clase deben ser un número entero')
  .min(1, 'Los créditos por clase deben ser al menos 1')
  .optional();

/** One sellable bundle: a name, a positive credit count, a price, and a validity. */
const creditPackage = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'El nombre del paquete es obligatorio')
    .max(40, 'El nombre del paquete no puede superar los 40 caracteres'),
  credits: z.coerce
    .number()
    .int('Los créditos del paquete deben ser un número entero')
    .min(1, 'El paquete debe incluir al menos 1 crédito'),
  price: z.coerce.number().finite().min(0, 'El precio del paquete no puede ser negativo'),
  validityDays: z.coerce
    .number()
    .int('La validez debe ser un número entero de días')
    .min(1, 'La validez debe ser al menos 1 día'),
});

/** PATCH body: every field is optional, `null` clears a value. */
export const updateSettingsBody = z.object({
  whatsappNumber,
  supportHours,
  cuotaPrice,
  creditsPerClass,
  creditPackages: z
    .array(creditPackage)
    .max(MAX_CREDIT_PACKAGES, `No se pueden configurar más de ${MAX_CREDIT_PACKAGES} paquetes`)
    .optional(),
});

export type UpdateSettingsBody = z.infer<typeof updateSettingsBody>;

/** Public settings shape; `null` means the tenant has not configured it yet. */
export interface SettingsView {
  whatsappNumber: string | null;
  supportHours: string | null;
  cuotaPrice: number | null;
  creditsPerClass: number;
  creditPackages: CreditPackage[];
}
