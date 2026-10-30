import { alpha } from '@mui/material/styles';
import type { Theme } from '@mui/material/styles';

/**
 * Height reserved for the fixed member bottom navigation, excluding the iOS
 * safe-area inset (which callers add on top of this value).
 */
export const BOTTOM_NAV_HEIGHT = 80;

/**
 * Chrome surface shared by the app bars and the bottom navigation: the dark
 * brand panel at reduced opacity so content shows through the 16px blur.
 */
export function chromeSurface(theme: Theme) {
  return {
    bgcolor: alpha(theme.tokens.color.surfaceContainerLowest, 0.72),
    backgroundImage: 'none',
    backdropFilter: 'blur(16px)',
    WebkitBackdropFilter: 'blur(16px)',
  };
}
