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
  flexShrink: 0,
} as const;

/**
 * Brand wordmark used across the app. The SVG is a transparent landscape
 * 1600 × 600 asset, so it blends into the dark surfaces without a plate.
 *
 * Sizing is controlled by `height` (and optionally `width`); pass `radius` to
 * round the corners for large placements such as the invitation card.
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
