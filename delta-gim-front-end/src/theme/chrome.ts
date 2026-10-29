import { alpha } from '@mui/material/styles';
import type { Theme } from '@mui/material/styles';

/**
 * Chrome surface shared by the app bars: the dark brand panel at reduced
 * opacity so content shows through the 16px blur.
 */
export function chromeSurface(theme: Theme) {
  return {
    bgcolor: alpha(theme.tokens.color.surfaceContainerLowest, 0.72),
    backgroundImage: 'none',
    backdropFilter: 'blur(16px)',
    WebkitBackdropFilter: 'blur(16px)',
  };
}
