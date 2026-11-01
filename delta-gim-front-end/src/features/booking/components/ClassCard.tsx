import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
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
   * When provided, the activity name becomes a link that opens the activity
   * detail. Staff usages omit it, so the title stays a plain heading.
   */
  readonly onOpenActivity?: (activityId: string) => void;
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

function formatTimeRange(session: Session): string {
  const formatter = timeFormatter(session.timezone);
  return `${formatter.format(new Date(session.startAt))} – ${formatter.format(new Date(session.endAt))}`;
}

/** Class card with a single action: book, or join the waitlist when sold out. */
export function ClassCard({
  session,
  activity,
  isBooked = false,
  isBooking = false,
  isJoiningWaitlist = false,
  onBook,
  onJoinWaitlist,
  onOpenActivity,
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
      <CardContent sx={{ pb: started ? 1.5 : 1 }}>
        <Stack
          direction="row"
          spacing={1.5}
          sx={{ justifyContent: 'space-between', alignItems: 'flex-start' }}
        >
          <Stack spacing={0.5} sx={{ minWidth: 0 }}>
            {onOpenActivity ? (
              <Typography
                variant="h6"
                component="button"
                type="button"
                noWrap
                onClick={() => onOpenActivity(session.activityId)}
                sx={{
                  p: 0,
                  border: 0,
                  background: 'none',
                  color: 'inherit',
                  textAlign: 'left',
                  minHeight: 44,
                  display: 'flex',
                  alignItems: 'center',
                  cursor: 'pointer',
                  '&:hover': { textDecoration: 'underline' },
                  '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' },
                }}
              >
                {activityName}
              </Typography>
            ) : (
              <Typography variant="h6" component="h2" noWrap>
                {activityName}
              </Typography>
            )}
            <Typography variant="body2" color="text.secondary">
              {formatTimeRange(session)}
            </Typography>
            <CoachBadge coach={session.coach} />
            {activity?.creditKind === 'personal' ? (
              <Chip
                size="small"
                variant="outlined"
                color="secondary"
                label={CREDIT_KIND_LABELS.personal}
                sx={{ alignSelf: 'flex-start', height: 24, fontWeight: 700 }}
              />
            ) : null}
          </Stack>
          <AvailabilityBadge
            availableSpots={session.availableSpots}
            waitingCount={session.waitingCount}
          />
        </Stack>
      </CardContent>

      {started ? null : (
        <CardActions sx={{ px: 2, pt: 0, pb: 2 }}>
          {showBooked ? (
            <Button
              fullWidth
              size="small"
              variant="outlined"
              disabled
              startIcon={<MaterialSymbol name="check" size={16} />}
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
            >
              {actionLabel}
            </Button>
          )}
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
