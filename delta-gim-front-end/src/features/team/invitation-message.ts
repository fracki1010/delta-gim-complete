import { roleLabel } from '../auth/roles';
import type { Invitation } from './types';

const EXPIRY_FORMATTER = new Intl.DateTimeFormat('es-AR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/**
 * Invitee display name for the card. Falls back to a neutral word when the
 * admin did not provide a name, so the invite never leaks the email address.
 */
export function inviteeName(invitation: Pick<Invitation, 'name'>): string {
  const explicit = invitation.name?.trim();
  return explicit && explicit.length > 0 ? explicit : 'vos';
}

/** Spanish long date used on the card; falls back to the raw value if invalid. */
export function formatExpiryDate(expiresAt: string): string {
  const date = new Date(expiresAt);
  return Number.isNaN(date.getTime()) ? expiresAt : EXPIRY_FORMATTER.format(date);
}

/**
 * Personalized WhatsApp greeting sent alongside the invitation card. It never
 * includes the invited email: the invitee just has to open the link and sign in
 * with Google.
 */
export function buildWhatsAppMessage(invitation: Invitation, origin: string): string {
  const name = invitation.name?.trim();
  const greeting = name ? `¡Hola ${name}!` : '¡Hola!';
  return [
    `${greeting} Te esperamos en DELTA GIM.`,
    `Te invitamos a sumarte como ${roleLabel(invitation.role)}.`,
    'Iniciá sesión con Google desde este link:',
    origin,
    '',
    `La invitación vence el ${formatExpiryDate(invitation.expiresAt)}.`,
  ].join('\n');
}

/** `wa.me` deep link that carries the encoded greeting as text. */
export function whatsAppShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

/** Safe file base name derived from the invited email. */
export function invitationFileBaseName(invitation: Pick<Invitation, 'email'>): string {
  const local = invitation.email.split('@')[0] ?? 'invitacion';
  const slug = local.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  return `invitacion-${slug || 'personal'}`;
}
