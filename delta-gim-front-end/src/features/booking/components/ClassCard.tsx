import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import CardActions from '@mui/material/CardActions';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import type { Activity } from '../../activities/types';
import { CREDIT_KIND_LABELS } from '../../passes/lib/format';
import type { Session } from '../../sessions/types';
import { getAvailabilityState } from '../lib/availability';
import { AvailabilityBadge } from './AvailabilityBadge';
import { CoachBadge } from './CoachBadge';

export interface ClassCardProps {
  readonly session: Session;
  readonly activity?: Activity;
  /** The member already holds a booking for this session. */
  readonly isBooked?: boolean;
  /** A book request for this session is in flight. */
  readonly isBooking?: boolean;
  /** A waitlist-join request for this session is in flight. */
  readonly isJoiningWaitlist?: boolean;
  readonly onBook?: (sessionId: string) => void;
  readonly onJoinWaitlist?: (sessionId: string) => void;
  /**
   * When provided, the whole card becomes the tap target and opens the class
   * detail. The detail owns booking, so no inline action is rendered.
   */
  readonly onOpen?: (sessionId: string) => void;
  /** CSS animation delay for the list entrance; omitted in static usages. */
  readonly entranceDelay?: string;
}

const timeFormatters = new Map<string, Intl.DateTimeFormat>();

function timeFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = timeFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('es-AR', {
      hour: 'numeric',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone,
    });
    timeFormatters.set(timeZone, formatter);
  }
  return formatter;
}

interface TimeParts {
  readonly start: string;
  readonly end: string;
}

/** 24-hour start and end labels in the session's own zone. */
function formatTimeParts(session: Session): TimeParts {
  const formatter = timeFormatter(session.timezone);
  return {
    start: formatter.format(new Date(session.startAt)),
    end: formatter.format(new Date(session.endAt)),
  };
}

/** Class card anchored on the start time; opens the detail or books inline. */
export function ClassCard({
  session,
  activity,
  isBooked = false,
  isBooking = false,
  isJoiningWaitlist = false,
  onBook,
  onJoinWaitlist,
  onOpen,
  entranceDelay,
}: ClassCardProps) {
  const theme = useTheme();
  const { color } = theme.tokens;
  // The session carries its own activity identity, so an inactive template
  // that dropped out of the active catalog still shows its real name.
  const activityName = session.activity?.name ?? activity?.name ?? 'Clase';
  const accentColor = session.activity?.color ?? activity?.color ?? 'primary.main';
  const availability = getAvailabilityState(session.availableSpots);
  const started = Date.parse(session.startAt) <= Date.now();
  const soldOut = availability === 'sold-out';
  const pending = soldOut ? isJoiningWaitlist : isBooking;
  // While a booking is in flight the pending label wins over the optimistic
  // "Booked" state, so the tap visibly does something.
  const showBooked = isBooked && !isBooking;
  const actionLabel = soldOut
    ? pending
      ? 'Uniéndote…'
      : 'Unirse a la lista de espera'
    : pending
      ? 'Reservando…'
      : 'Reservar';
  const time = formatTimeParts(session);

  const content = (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'flex-start', minWidth: 0 }}>
      <Box data-testid="class-card-time" sx={{ minWidth: 72, flexShrink: 0 }}>
        <Typography
          variant="h4"
          component="span"
          sx={{
            display: 'block',
            fontWeight: 700,
            lineHeight: 1,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {time.start}
        </Typography>
        <Typography
          variant="caption"
          color="text.secondary"
          component="span"
          sx={{ display: 'block', mt: 0.25 }}
        >
          – {time.end}
        </Typography>
      </Box>

      <Stack spacing={0.5} sx={{ minWidth: 0, flexGrow: 1 }}>
        <Typography
          variant="h6"
          component={onOpen ? 'span' : 'h2'}
          noWrap
          sx={onOpen ? { display: 'block' } : undefined}
        >
          {activityName}
        </Typography>
        <CoachBadge coach={session.coach} />
        <Stack direction="row" spacing={0.75} sx={{ flexWrap: 'wrap', rowGap: 0.5, mt: 0.25 }}>
          <AvailabilityBadge
            availableSpots={session.availableSpots}
            waitingCount={session.waitingCount}
          />
          {isBooked ? (
            <Chip
              size="small"
              color="primary"
              label="Reservada"
              sx={{ fontWeight: 600, flexShrink: 0 }}
            />
          ) : null}
          {activity?.creditKind === 'personal' ? (
            <Chip
              size="small"
              variant="outlined"
              color="secondary"
              label={CREDIT_KIND_LABELS.personal}
              sx={{ height: 24, fontWeight: 700 }}
            />
          ) : null}
        </Stack>
      </Stack>
    </Stack>
  );

  return (
    <Card
      data-testid="class-card"
      elevation={0}
      className={entranceDelay ? 'stagger-enter' : undefined}
      style={entranceDelay ? { animationDelay: entranceDelay } : undefined}
      sx={{
        bgcolor: color.surfaceContainerLow,
        border: 1,
        borderColor: 'divider',
        borderLeft: 4,
        borderLeftColor: accentColor,
      }}
    >
      {onOpen ? (
        <CardActionArea
          onClick={() => onOpen(session.id)}
          aria-label={`Ver detalle de ${activityName}`}
          sx={{ p: 2, textAlign: 'left' }}
        >
          {content}
        </CardActionArea>
      ) : (
        <CardContent sx={{ p: 2, pb: started ? 1.5 : 1 }}>{content}</CardContent>
      )}

      {!onOpen && !started ? (
        <CardActions sx={{ px: 2, pt: 0, pb: 2 }}>
          {showBooked ? (
            <Button
              fullWidth
              size="small"
              variant="outlined"
              disabled
              startIcon={<MaterialSymbol name="check" size={16} />}
              sx={{ minHeight: 44 }}
            >
              Reservada
            </Button>
          ) : (
            <Button
              fullWidth
              size="small"
              variant={soldOut ? 'outlined' : 'contained'}
              disabled={pending}
              onClick={() => (soldOut ? onJoinWaitlist?.(session.id) : onBook?.(session.id))}
              sx={{ minHeight: 44 }}
            >
              {actionLabel}
            </Button>
          )}
        </CardActions>
      ) : null}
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
