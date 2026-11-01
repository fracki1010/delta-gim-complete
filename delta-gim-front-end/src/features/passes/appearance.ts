import type { CreditKind } from './types';

/**
 * Visual language for the two credit families. One accent per family keeps the
 * member profile, the staff console and the pass rows in sync: teal reads as
 * the everyday general credit, violet marks the premium personalized one.
 * Surfaces should use `alpha(color, 0.12..0.18)`; the solid color is reserved
 * for icons, numbers and accents so contrast stays readable on the dark theme.
 */
export interface CreditKindMeta {
  /** Spanish tile heading. */
  readonly label: string;
  /** Spanish one-line hint that explains where the credits apply. */
  readonly description: string;
  /** Solid accent for icons, numbers and borders. */
  readonly color: string;
  /** Material Symbols ligature name. */
  readonly icon: string;
}

export const CREDIT_KIND_META: Record<CreditKind, CreditKindMeta> = {
  general: {
    label: 'Generales',
    description: 'Para clases grupales',
    color: '#2DD4BF',
    icon: 'groups',
  },
  personal: {
    label: 'Personalizados',
    description: 'Para clases personalizadas',
    color: '#C084FC',
    icon: 'person',
  },
};
