import { IANAZone } from 'luxon';
import { z } from 'zod';

import { CREDIT_KINDS } from '../../models/pass.js';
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

/** IANA zone the gym uses to build agenda days; must resolve in the runtime. */
const timezone = z
  .string()
  .trim()
  .refine((value) => IANAZone.isValidZone(value), 'La zona horaria debe ser IANA válida')
  .optional();

/** Default credits per class; must be a whole number of at least one. */
const creditsPerClass = z.coerce
  .number()
  .int('Los créditos por clase deben ser un número entero')
  .min(1, 'Los créditos por clase deben ser al menos 1')
  .optional();

/** General credits a personalized class costs without a personal pass. */
const generalCreditsForPersonal = z.coerce
  .number()
  .int('Los créditos generales para personalizadas deben ser un número entero')
  .min(1, 'Los créditos generales para personalizadas deben ser al menos 1')
  .optional();

/** Minutes after a session end during which check-in stays open. */
const checkInGraceMinutes = z.coerce
  .number()
  .int('Los minutos de gracia para el check-in deben ser un número entero')
  .min(0, 'Los minutos de gracia no pueden ser negativos')
  .max(1440, 'Los minutos de gracia no pueden superar los 1440')
  .optional();

/** Minutes before a class starts after which members can no longer book (max one week). */
const bookingCutoffMinutes = z.coerce
  .number()
  .int('Los minutos de cierre de inscripciones deben ser un número entero')
  .min(0, 'Los minutos de cierre no pueden ser negativos')
  .max(10080, 'Los minutos de cierre no pueden superar 10080 (7 días)')
  .optional();

/** Days ahead a member can book (1 to 365); blank or null means no limit. */
const bookingWindowDays = z
  .preprocess(
    (value) => (value === '' ? null : value),
    z.union([z.null(), z.coerce.number().int().min(1).max(365)]),
  )
  .optional();

/** Minutes before a class after which a member cancel frees the seat but forfeits the credit; blank or null means no cutoff. */
const memberCancelCutoffMinutes = z
  .preprocess(
    (value) => (value === '' ? null : value),
    z.union([z.null(), z.coerce.number().int().min(0).max(10080)]),
  )
  .optional();

/** Classes per gym-local day a member may hold; blank or null means no limit. */
const memberDailyBookingLimit = z
  .preprocess(
    (value) => (value === '' ? null : value),
    z.union([z.null(), z.coerce.number().int().min(1).max(50)]),
  )
  .optional();

/** Minutes before a booked class when its reminder goes out (5 minutes to 24 hours). */
const reminderLeadMinutes = z.coerce
  .number()
  .int('Los minutos de recordatorio deben ser un número entero')
  .min(5, 'El recordatorio debe ser de al menos 5 minutos antes')
  .max(1440, 'El recordatorio no puede superar 1440 minutos (24 horas)')
  .optional();

/** Default validity of a new invitation in days (1 to 365, the request maximum). */
const invitationExpiryDays = z.coerce
  .number()
  .int('Los días de vencimiento deben ser un número entero')
  .min(1, 'Las invitaciones deben vencer en al menos 1 día')
  .max(365, 'Las invitaciones no pueden vencer después de 365 días')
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
  /** Credit family the bundle grants; defaults to `general`. */
  kind: z.enum(CREDIT_KINDS).default('general'),
});

/** PATCH body: every field is optional, `null` clears a value. */
export const updateSettingsBody = z.object({
  whatsappNumber,
  supportHours,
  timezone,
  creditsPerClass,
  generalCreditsForPersonal,
  checkInGraceMinutes,
  bookingCutoffMinutes,
  memberCancelCutoffMinutes,
  memberDailyBookingLimit,
  bookingWindowDays,
  reminderLeadMinutes,
  invitationExpiryDays,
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
  /** IANA zone used to resolve agenda days and date-only boundaries. */
  timezone: string;
  creditsPerClass: number;
  generalCreditsForPersonal: number;
  checkInGraceMinutes: number;
  bookingCutoffMinutes: number;
  memberCancelCutoffMinutes: number | null;
  memberDailyBookingLimit: number | null;
  bookingWindowDays: number | null;
  reminderLeadMinutes: number;
  invitationExpiryDays: number;
  creditPackages: CreditPackage[];
}
