import { brandTokens } from '../../theme/tokens';

const { stepMs, maxItems } = brandTokens.motion.stagger;

/**
 * Delay for one item in a capped entrance stagger. Items past the cap share the
 * last step so a long list settles at the same time as a short one.
 */
export function staggerDelay(index: number): string {
  return `${Math.min(index, maxItems - 1) * stepMs}ms`;
}
