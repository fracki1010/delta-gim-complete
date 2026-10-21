import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardActions from '@mui/material/CardActions';
import CardContent from '@mui/material/CardContent';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import type { Activity } from '../../activities/types';
import type { Session } from '../../sessions/types';
import { getAvailabilityState } from '../lib/availability';
import { AvailabilityBadge } from './AvailabilityBadge';

export interface ClassCardProps {
  readonly session: Session;
  readonly activity?: Activity;
}

const timeFormatters = new Map<string, Intl.DateTimeFormat>();

function timeFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = timeFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone,
    });
    timeFormatters.set(timeZone, formatter);
  }
  return formatter;
}

function formatTimeRange(session: Session): string {
  const formatter = timeFormatter(session.timezone);
  return `${formatter.format(new Date(session.startAt))} – ${formatter.format(new Date(session.endAt))}`;
}

function formatPlace(session: Session): string {
  return [session.location, session.zone].filter(Boolean).join(' · ') || 'Location TBA';
}

/** Read-only class card. Slice 1 renders disabled action placeholders. */
export function ClassCard({ session, activity }: ClassCardProps) {
  const theme = useTheme();
  const { color } = theme.tokens;
  const availability = getAvailabilityState(session.availableSpots);
  const started = Date.parse(session.startAt) <= Date.now();

  return (
    <Card
      data-testid="class-card"
      elevation={0}
      sx={{
        bgcolor: color.surfaceContainerLow,
        border: 1,
        borderColor: 'divider',
        borderLeft: 4,
        borderLeftColor: activity?.color ?? 'primary.main',
      }}
    >
      <CardContent sx={{ pb: started ? 1.5 : 1 }}>
        <Stack
          direction="row"
          spacing={1.5}
          sx={{ justifyContent: 'space-between', alignItems: 'flex-start' }}
        >
          <Stack spacing={0.5} sx={{ minWidth: 0 }}>
            <Typography variant="h6" component="h2" noWrap>
              {activity?.name ?? 'Class'}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {formatTimeRange(session)} · {formatPlace(session)}
            </Typography>
            <Stack
              direction="row"
              spacing={0.5}
              sx={{ alignItems: 'center', color: 'text.secondary' }}
            >
              <MaterialSymbol name="person" size={16} />
              <Typography variant="caption">Coach to be announced</Typography>
            </Stack>
          </Stack>
          <AvailabilityBadge availableSpots={session.availableSpots} />
        </Stack>
      </CardContent>

      {started ? null : (
        <CardActions sx={{ px: 2, pt: 0, pb: 2 }}>
          <Button
            fullWidth
            size="small"
            variant={availability === 'sold-out' ? 'outlined' : 'contained'}
            disabled
          >
            {availability === 'sold-out' ? 'Join waitlist' : 'Book'}
          </Button>
        </CardActions>
      )}
    </Card>
  );
}

/** Loading placeholder that mirrors the card layout. */
export function ClassCardSkeleton() {
  return (
    <Card
      data-testid="class-skeleton"
      elevation={0}
      sx={{ p: 2, border: 1, borderColor: 'divider' }}
    >
      <Stack spacing={1}>
        <Skeleton variant="text" width="45%" height={28} />
        <Skeleton variant="text" width="70%" />
        <Skeleton variant="text" width="35%" />
        <Skeleton variant="rounded" height={32} />
      </Stack>
    </Card>
  );
}
