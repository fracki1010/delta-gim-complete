/** Opening message shared by every support entry point. */
export const WHATSAPP_SUPPORT_MESSAGE = 'Hola, necesito ayuda con DELTA GIM.';

/**
 * Build a `wa.me` deep link from a display number.
 *
 * WhatsApp only accepts digits in the path, so formatting characters are
 * stripped here; a leading `+` is intentionally dropped as well. The optional
 * message is URL-encoded and passed as the `text` query parameter.
 */
export function whatsAppLink(number: string, message?: string): string {
  const digits = number.replace(/\D/g, '');
  const base = `https://wa.me/${digits}`;
  const text = message?.trim();

  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}
