import { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Paper from '@mui/material/Paper';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { useNavigate, useParams } from 'react-router';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { Toast, describeMutationError } from '../../../components/ui/Toast';
import type { ToastMessage } from '../../../components/ui/Toast';
import { memberContentMaxWidth } from '../../../layouts/memberContent';
import { ClassCard, ClassCardSkeleton } from '../../booking/components/ClassCard';
import {
  formatDayAriaLabel,
  groupSessionsByDay,
  resolveAgendaTimeZone,
} from '../../booking/lib/dates';
import { useBookSession, useMyBookings } from '../../bookings/hooks';
import { useSettings } from '../../settings/hooks';
import { useJoinWaitlist } from '../../waitlist/hooks';
import { CREDIT_KIND_LABELS } from '../../passes/lib/format';
import { ACTIVITY_CATEGORY_ICONS, ACTIVITY_CATEGORY_LABELS, CATEGORY_COLORS } from '../appearance';
import { useActivitySchedule } from '../hooks';

const EMPTY_SCHEDULE_MESSAGE = 'Esta actividad todavía no tiene horarios.';

/** Spanish copy for a resolved credit cost, singular or plural. */
function describeCredits(credits: number): string {
  return credits === 1 ? '1 crédito por clase' : `${credits} créditos por clase`;
}

interface InfoItemProps {
  readonly icon: string;
  readonly label: string;
  readonly value: string;
}

/** One label/value pair in the activity info grid. */
function InfoItem({ icon, label, value }: InfoItemProps) {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
      <MaterialSymbol name={icon} size={20} />
      <Box sx={{ minWidth: 0 }}>
        <Typography
          variant="caption"
          color="text.secondary"
          component="span"
          sx={{ display: 'block' }}
        >
          {label}
        </Typography>
        <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>
          {value}
        </Typography>
      </Box>
    </Stack>
  );
}

/**
 * Activity detail for members: header identity, catalog info, and the upcoming
 * schedule. The schedule reuses `ClassCard`, so a member can book or join the
 * waitlist without leaving the page.
 */
export function ActivityDetailPage() {
  const theme = useTheme();
  const navigate = useNavigate();
  const { activityId = '' } = useParams();

  const scheduleQuery = useActivitySchedule(activityId);
  // Credits per class fall back to the tenant default when the activity does
  // not override them.
  const settingsQuery = useSettings();
  const myBookings = useMyBookings();
  const bookMutation = useBookSession();
  const waitlistMutation = useJoinWaitlist();
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const schedule = scheduleQuery.data;
  const activity = schedule?.activity;
  const sessions = useMemo(() => schedule?.sessions ?? [], [schedule]);
  const timeZone = useMemo(() => resolveAgendaTimeZone(sessions), [sessions]);

  const groupedDays = useMemo(() => {
    const groups = groupSessionsByDay(sessions, timeZone);
    return Object.keys(groups)
      .sort()
      .map((day) => ({ day, items: groups[day] ?? [] }));
  }, [sessions, timeZone]);

  const bookedSessionIds = useMemo(
    () =>
      new Set(
        (myBookings.data ?? [])
          .filter((booking) => booking.status === 'booked')
          .map((booking) => booking.sessionId),
      ),
    [myBookings.data],
  );

  const bookSessionId = bookMutation.isPending ? bookMutation.variables : undefined;
  const waitlistSessionId = waitlistMutation.isPending ? waitlistMutation.variables : undefined;

  const handleBook = (sessionId: string) => {
    bookMutation.mutate(sessionId, {
      onSuccess: () =>
        setToast({ severity: 'success', message: 'Reserva confirmada. ¡Nos vemos allí!' }),
      onError: (error) => setToast({ severity: 'error', message: describeMutationError(error) }),
    });
  };

  const handleJoinWaitlist = (sessionId: string) => {
    waitlistMutation.mutate(sessionId, {
      onSuccess: (result) =>
        setToast({
          severity: 'success',
          message: `Estás en el puesto #${result.position} de la lista de espera.`,
        }),
      onError: (error) => setToast({ severity: 'error', message: describeMutationError(error) }),
    });
  };

  const accent = activity?.color ?? CATEGORY_COLORS[activity?.category ?? 'other'];
  const icon = activity?.icon ?? ACTIVITY_CATEGORY_ICONS[activity?.category ?? 'other'];
  const place = activity ? [activity.location, activity.zone].filter(Boolean).join(' · ') : '';
  const credits = activity
    ? (activity.creditCost ?? settingsQuery.data?.creditsPerClass ?? null)
    : null;
  // A higher-than-default cost is worth surfacing before the member books.
  const premiumCredits =
    activity?.creditCost != null && activity.creditCost > 1 ? activity.creditCost : null;

  return (
    <Box
      sx={{
        px: { xs: 2, md: 4 },
        py: 2,
        mx: 'auto',
        maxWidth: memberContentMaxWidth,
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
      }}
    >
      <Button
        variant="text"
        color="inherit"
        startIcon={<MaterialSymbol name="arrow_back" size={18} />}
        onClick={() => navigate('/member')}
        sx={{ alignSelf: 'flex-start', px: 0.5 }}
      >
        Volver a Reservar
      </Button>

      {scheduleQuery.isError ? (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={() => void scheduleQuery.refetch()}>
              Reintentar
            </Button>
          }
        >
          No pudimos cargar la actividad.
        </Alert>
      ) : scheduleQuery.isPending || !activity ? (
        <>
          <Paper
            elevation={0}
            data-testid="activity-detail-skeleton"
            sx={{ p: 2.5, border: 1, borderColor: 'divider', borderRadius: 3 }}
          >
            <Stack spacing={1.5}>
              <Skeleton variant="text" width="45%" height={36} />
              <Skeleton variant="text" width="35%" />
              <Skeleton variant="rounded" height={48} />
            </Stack>
          </Paper>
          <ClassCardSkeleton />
        </>
      ) : (
        <>
          <Paper
            elevation={0}
            sx={{
              p: 2.5,
              display: 'flex',
              alignItems: 'flex-start',
              gap: 1.5,
              bgcolor: theme.tokens.color.surfaceContainerLow,
              border: 1,
              borderColor: 'divider',
              borderLeft: 6,
              borderLeftColor: accent,
              borderRadius: 3,
            }}
          >
            <Box
              aria-hidden
              sx={{
                width: 48,
                height: 48,
                borderRadius: '50%',
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
                color: accent,
                bgcolor: alpha(accent, 0.16),
              }}
            >
              <MaterialSymbol name={icon} size={26} />
            </Box>

            <Stack spacing={0.75} sx={{ flexGrow: 1, minWidth: 0 }}>
              <Typography variant="h5" component="h1" noWrap>
                {activity.name}
              </Typography>
              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
                <Chip size="small" label={ACTIVITY_CATEGORY_LABELS[activity.category]} />
                {activity.creditKind === 'personal' ? (
                  <Chip
                    size="small"
                    variant="outlined"
                    color="secondary"
                    label={CREDIT_KIND_LABELS.personal}
                  />
                ) : null}
                {schedule?.coach ? (
                  <Chip
                    size="small"
                    variant="outlined"
                    icon={<MaterialSymbol name="person" size={16} />}
                    label={schedule.coach.name}
                  />
                ) : null}
                {premiumCredits ? (
                  <Chip size="small" color="primary" label={`${premiumCredits} créditos`} />
                ) : null}
              </Stack>
            </Stack>
          </Paper>

          <Paper
            elevation={0}
            sx={{
              p: 2.5,
              bgcolor: theme.tokens.color.surfaceContainerLow,
              border: 1,
              borderColor: 'divider',
              borderRadius: 3,
            }}
          >
            <Stack spacing={1.5}>
              {activity.description ? (
                <Typography variant="body2">{activity.description}</Typography>
              ) : null}
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
                  gap: 1.5,
                }}
              >
                <InfoItem
                  icon="schedule"
                  label="Duración"
                  value={`${activity.durationMinutes} min`}
                />
                <InfoItem
                  icon="groups"
                  label="Capacidad"
                  value={`${activity.defaultCapacity} lugares`}
                />
                {place ? <InfoItem icon="location_on" label="Ubicación" value={place} /> : null}
                {credits != null ? (
                  <InfoItem icon="toll" label="Créditos" value={describeCredits(credits)} />
                ) : null}
              </Box>
            </Stack>
          </Paper>

          <Box
            component="section"
            aria-labelledby="activity-schedule-heading"
            sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}
          >
            <Typography id="activity-schedule-heading" variant="h6" component="h2">
              Horarios
            </Typography>

            {groupedDays.length === 0 ? (
              <Paper
                elevation={0}
                data-testid="activity-schedule-empty"
                sx={{
                  p: 3,
                  textAlign: 'center',
                  bgcolor: theme.tokens.color.surfaceContainerLow,
                  border: 1,
                  borderColor: 'divider',
                  borderRadius: 3,
                }}
              >
                <MaterialSymbol name="event_busy" size={32} />
                <Typography variant="h6" sx={{ mt: 1 }}>
                  {EMPTY_SCHEDULE_MESSAGE}
                </Typography>
              </Paper>
            ) : (
              groupedDays.map(({ day, items }) => (
                <Box key={day} sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                  <Typography
                    variant="subtitle2"
                    color="text.secondary"
                    sx={{ textTransform: 'capitalize' }}
                  >
                    {formatDayAriaLabel(day)}
                  </Typography>
                  <Box
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
                      gap: 1.5,
                    }}
                  >
                    {items.map((session) => (
                      <ClassCard
                        key={session.id}
                        session={session}
                        activity={activity}
                        isBooked={bookedSessionIds.has(session.id)}
                        isBooking={bookSessionId === session.id}
                        isJoiningWaitlist={waitlistSessionId === session.id}
                        onBook={handleBook}
                        onJoinWaitlist={handleJoinWaitlist}
                      />
                    ))}
                  </Box>
                </Box>
              ))
            )}
          </Box>
        </>
      )}

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Box>
  );
}
