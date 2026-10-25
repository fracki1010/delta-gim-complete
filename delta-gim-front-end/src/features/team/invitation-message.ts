import { roleLabel } from '../auth/roles';
import type { Invitation } from './types';

const EXPIRY_FORMATTER = new Intl.DateTimeFormat('es-AR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/**
 * Invitee display name for the card and message. Falls back to the local part
 * of the email when the admin did not provide a name.
 */
export function inviteeName(invitation: Pick<Invitation, 'name' | 'email'>): string {
  const explicit = invitation.name?.trim();
  if (explicit) return explicit;

  const [local] = invitation.email.split('@');
  return local && local.length > 0 ? local : invitation.email;
}

/** Spanish long date used on the card; falls back to the raw value if invalid. */
export function formatExpiryDate(expiresAt: string): string {
  const date = new Date(expiresAt);
  return Number.isNaN(date.getTime()) ? expiresAt : EXPIRY_FORMATTER.format(date);
}

/** Personalized WhatsApp greeting sent alongside the invitation card. */
export function buildWhatsAppMessage(invitation: Invitation, origin: string): string {
  const name = inviteeName(invitation);
  return [
    `¡Hola ${name}! Te esperamos en delta-gim.`,
    `Te invitamos a sumarte como ${roleLabel(invitation.role)}.`,
    `Ingresá con tu cuenta de Google usando este correo: ${invitation.email}`,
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
