import { useMemo } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import ListItemButton from '@mui/material/ListItemButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import type { ToastMessage } from '../../../components/ui/Toast';
import { useActivities } from '../../activities/hooks';
import { describeAvailability } from '../../booking/lib/availability';
import { addDaysToKey, toDateKey, todayDateKey } from '../../booking/lib/dates';
import { useBookOnBehalf } from '../../bookings/hooks';
import { useAgenda } from '../../sessions/hooks';
import type { Session } from '../../sessions/types';
import { formatDayLabel, formatSessionClock } from '../lib/agenda';
import { describeOnBehalfError } from './BookOnBehalfDialog';
import { QueryStateBoundary } from './QueryStateBoundary';

/** The desk can book a member into any scheduled class that still has seats. */
const BOOKABLE_SPOTS = 1;

function isBookable(session: Session): boolean {
  return session.status === 'scheduled' && session.availableSpots >= BOOKABLE_SPOTS;
}

export interface BookMemberSessionDialogProps {
  readonly open: boolean;
  readonly memberId: string;
  readonly memberName: string;
  readonly onClose: () => void;
  readonly onFeedback: (toast: ToastMessage) => void;
}

/**
 * Member-first booking flow: reception opens a member profile, sees the upcoming
 * week of classes and books them in one tap. Sessions are pool-aware, so the
 * seat count matches the member agenda. The dialog stays open on failure and
 * maps the server codes to desk-friendly Spanish.
 */
export function BookMemberSessionDialog({
  open,
  memberId,
  memberName,
  onClose,
  onFeedback,
}: BookMemberSessionDialogProps) {
  const theme = useTheme();
  const { color } = theme.tokens;
  const today = todayDateKey();
  const sessionsQuery = useAgenda(today, addDaysToKey(today, 6), { enabled: open });
  const activitiesQuery = useActivities();
  const mutation = useBookOnBehalf();

  const activities = useMemo(
    () => new Map((activitiesQuery.data ?? []).map((activity) => [activity.id, activity])),
    [activitiesQuery.data],
  );

  // Only classes that have not started and still have a free seat are useful.
  const upcoming = useMemo(() => {
    const now = Date.now();
    return (sessionsQuery.data ?? [])
      .filter((session) => session.status === 'scheduled' && Date.parse(session.startAt) > now)
      .sort((left, right) => Date.parse(left.startAt) - Date.parse(right.startAt));
  }, [sessionsQuery.data]);

  const book = (session: Session) => {
    if (!isBookable(session) || mutation.isPending) {
      return;
    }

    mutation.mutate(
      { sessionId: session.id, userId: memberId },
      {
        onSuccess: () => {
          onFeedback({ message: `${memberName} se anotó en la clase.`, severity: 'success' });
          onClose();
        },
      },
    );
  };

  return (
    <BottomSheet
      open={open}
      title={`Anotar a ${memberName} en una clase`}
      onClose={onClose}
      closeDisabled={mutation.isPending}
      footer={
        <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button onClick={onClose} disabled={mutation.isPending} sx={{ minHeight: 44 }}>
            Cerrar
          </Button>
        </Box>
      }
    >
      <Stack spacing={1.5} sx={{ py: 1 }}>
        <Typography variant="body2" color="text.secondary">
          Próximas clases de los próximos 7 días.
        </Typography>

        {mutation.isError ? (
          <Alert severity="error" role="alert">
            {describeOnBehalfError(mutation.error)}
          </Alert>
        ) : null}

        <QueryStateBoundary
          isLoading={sessionsQuery.isLoading}
          error={sessionsQuery.error}
          isEmpty={upcoming.length === 0}
          emptyMessage="No hay clases próximas para anotar."
          onRetry={() => void sessionsQuery.refetch()}
        >
          <Stack role="list" aria-label="Clases próximas" spacing={1}>
            {upcoming.map((session) => {
              const activity = activities.get(session.activityId);
              const soldOut = !isBookable(session);
              const clock = formatSessionClock(session.startAt, session.timezone);
              const day = formatDayLabel(toDateKey(session.startAt, session.timezone));
              const spots = describeAvailability(session.availableSpots, session.waitingCount);
              const isBooking = mutation.isPending && mutation.variables?.sessionId === session.id;

              return (
                <Box key={session.id} role="listitem">
                  <ListItemButton
                    disabled={soldOut || mutation.isPending}
                    onClick={() => book(session)}
                    aria-label={`${activity?.name ?? 'Clase'} · ${day} ${clock} · ${spots}`}
                    sx={{
                      gap: 1.5,
                      minHeight: 56,
                      border: `1px solid ${color.outlineVariant}`,
                      borderRadius: 3,
                      bgcolor: color.surfaceContainerLow,
                      '&:hover': {
                        borderColor: alpha(color.primaryContainer, 0.45),
                      },
                      '&.Mui-disabled': {
                        opacity: soldOut ? 0.7 : 1,
                      },
                    }}
                  >
                    <Stack spacing={0.25} sx={{ minWidth: 0, flexGrow: 1 }}>
                      <Typography variant="subtitle2" noWrap sx={{ fontWeight: 700 }}>
                        {activity?.name ?? 'Clase sin nombre'}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" noWrap component="p">
                        {day} · {clock}
                      </Typography>
                    </Stack>

                    <Stack
                      direction="row"
                      spacing={0.5}
                      sx={{ alignItems: 'center', color: 'text.secondary', flexShrink: 0 }}
                    >
                      <MaterialSymbol name="groups" size={16} />
                      <Typography variant="caption">{spots}</Typography>
                    </Stack>

                    {isBooking ? (
                      <CircularProgress size={18} />
                    ) : (
                      <MaterialSymbol name="chevron_right" size={20} />
                    )}
                  </ListItemButton>
                </Box>
              );
            })}
          </Stack>
        </QueryStateBoundary>
      </Stack>
    </BottomSheet>
  );
}
