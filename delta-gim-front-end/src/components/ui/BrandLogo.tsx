import Box from '@mui/material/Box';
import type { SxProps, Theme } from '@mui/material/styles';
import logoDeltaUrl from '../../assets/logo-delta.svg';

export interface BrandLogoProps {
  /** Rendered height in px. Width follows the logo's aspect ratio when unset. */
  readonly height?: number | string;
  /** Optional fixed width; leave unset to keep the intrinsic ratio. */
  readonly width?: number | string;
  /** Corner radius in px for the logo's black plate. */
  readonly radius?: number;
  /** Extra styles, merged last. */
  readonly sx?: SxProps<Theme>;
}

const baseSx = {
  display: 'block',
  maxWidth: '100%',
  objectFit: 'contain',
  // The SVG paints its own black plate; the literal default keeps the panel
  // solid while the image decodes and survives raw-DOM PNG export.
  bgcolor: '#000000',
  flexShrink: 0,
} as const;

/**
 * Brand wordmark used across the app. The SVG is a landscape 1600 × 600 asset
 * with a baked-in black background, so it renders as a softly rounded panel
 * that reads as intentional on the dark surfaces instead of a stray rectangle.
 *
 * Sizing is controlled by `height` (and optionally `width`); pass `radius` to
 * tune the plate corners for large placements such as the invitation card.
 */
export function BrandLogo({ height = 28, width, radius = 6, sx }: BrandLogoProps) {
  const extraSx = Array.isArray(sx) ? sx : sx ? [sx] : [];

  return (
    <Box
      component="img"
      src={logoDeltaUrl}
      alt="DELTA GIM"
      sx={[
        {
          ...baseSx,
          height,
          width: width ?? 'auto',
          borderRadius: `${radius}px`,
        },
        ...extraSx,
      ]}
    />
  );
}
