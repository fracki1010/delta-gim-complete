import Chip from '@mui/material/Chip';
import { useTheme } from '@mui/material/styles';
import { describeAvailability, getAvailabilityState } from '../lib/availability';

export interface AvailabilityBadgeProps {
  readonly availableSpots: number;
  /** Queue depth when the session is sold out. */
  readonly waitingCount?: number;
}

/** Availability pill derived from the server's free-spot count. */
export function AvailabilityBadge({ availableSpots, waitingCount = 0 }: AvailabilityBadgeProps) {
  const theme = useTheme();
  const state = getAvailabilityState(availableSpots);
  const { color } = theme.tokens;

  const palette = {
    free: { bgcolor: color.tertiaryContainer, color: color.surface },
    'last-spots': { bgcolor: color.primaryContainer, color: color.onPrimary },
    'sold-out': { bgcolor: color.surfaceContainerHighest, color: color.onSurfaceVariant },
  } as const;

  return (
    <Chip
      size="small"
      label={describeAvailability(availableSpots, waitingCount)}
      sx={{ fontWeight: 600, flexShrink: 0, ...palette[state] }}
    />
  );
}
