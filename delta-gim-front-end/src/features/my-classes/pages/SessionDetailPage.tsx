import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Paper from '@mui/material/Paper';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { useNavigate, useParams } from 'react-router';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { Toast, describeMutationError } from '../../../components/ui/Toast';
import type { ToastMessage } from '../../../components/ui/Toast';
import { ApiError } from '../../../lib/api-client';
import { memberContentMaxWidth } from '../../../layouts/memberContent';
import {
  ACTIVITY_CATEGORY_ICONS,
  ACTIVITY_CATEGORY_LABELS,
  CATEGORY_COLORS,
} from '../../activities/appearance';
import { useActivities } from '../../activities/hooks';
import { describeAvailability } from '../../booking/lib/availability';
import { useBookSession, useCancelBooking, useMyBookings } from '../../bookings/hooks';
import type { Booking } from '../../bookings/types';
import { formatSessionClock } from '../../staff/lib/agenda';
import { useSession } from '../../sessions/hooks';
import type { Session } from '../../sessions/types';
import { useSettings } from '../../settings/hooks';
import { useJoinWaitlist, useMyWaitlist } from '../../waitlist/hooks';

const BACK_TO_CLASSES = 'Volver';

type StatusColor = 'default' | 'primary' | 'success' | 'warning' | 'error';

interface StatusChip {
  readonly label: string;
  readonly color: StatusColor;
}

/** Spanish copy for a resolved credit cost, singular or plural. */
function describeCredits(credits: number): string {
  return credits === 1 ? '1 crédito por clase' : `${credits} créditos por clase`;
}

/** Spanish copy for the tenant's cancel cutoff, for example `2 horas` or `45 minutos`. */
function describeCutoff(minutes: number): string {
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? '1 hora' : `${hours} horas`;
  }
  return `${minutes} minutos`;
}

/** Long local date in the session's own zone, for example `Lunes, 7 de enero`. */
function formatSessionDate(iso: string, timeZone: string): string {
  const label = new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone,
  }).format(new Date(iso));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** Minutes between the session bounds, guarding against a malformed window. */
function durationMinutes(session: Session): number {
  const start = Date.parse(session.startAt);
  const end = Date.parse(session.endAt);
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return 0;
  }
  return Math.max(0, Math.round((end - start) / 60_000));
}

/**
 * The member's relation to this occurrence. An active booking wins over a
 * waitlist slot; a locally confirmed cancellation shows `Cancelada` right away.
 */
function resolveMemberStatus(
  booking: Booking | undefined,
  waiting: boolean,
  cancelledLocally: boolean,
): StatusChip | null {
  if (cancelledLocally) {
    return { label: 'Cancelada', color: 'default' };
  }
  if (booking) {
    switch (booking.status) {
      case 'booked':
        return { label: 'Reservada', color: 'primary' };
      case 'attended':
        return { label: 'Asistida', color: 'success' };
      case 'cancelled':
        return { label: 'Cancelada', color: 'default' };
      case 'no_show':
        return { label: 'No asistió', color: 'error' };
    }
  }
  if (waiting) {
    return { label: 'En espera', color: 'warning' };
  }
  return null;
}

interface InfoItemProps {
  readonly icon: string;
  readonly label: string;
  readonly value: string;
}

/** One label/value pair in the session detail grid. */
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
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {value}
        </Typography>
      </Box>
    </Stack>
  );
}

/**
 * Member class detail opened from Mis Clases. It reads one occurrence by id and
 * shows the activity identity, the coach, the schedule and the booking status,
 * with a guarded cancel action while the class has not started yet.
 */
export function SessionDetailPage() {
  const theme = useTheme();
  const navigate = useNavigate();
  const { sessionId = '' } = useParams();

  const sessionQuery = useSession(sessionId);
  // Inactive templates remain available so a historical class keeps its name.
  const activitiesQuery = useActivities(true);
  const bookingsQuery = useMyBookings();
  const waitlistQuery = useMyWaitlist();
  const settingsQuery = useSettings();
  const bookMutation = useBookSession();
  const waitlistMutation = useJoinWaitlist();
  const cancelMutation = useCancelBooking();

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cancelledLocally, setCancelledLocally] = useState(false);

  const session = sessionQuery.data;
  const activity = session
    ? activitiesQuery.data?.find((item) => item.id === session.activityId)
    : undefined;

  // An active booking wins over a historical cancellation for the status chip.
  const bookings = bookingsQuery.data ?? [];
  const booking = session
    ? (bookings.find((row) => row.sessionId === session.id && row.status !== 'cancelled') ??
      bookings.find((row) => row.sessionId === session.id))
    : undefined;
  const waiting = Boolean(
    session &&
    (waitlistQuery.data ?? []).some(
      (row) => row.sessionId === session.id && row.status === 'waiting',
    ),
  );

  const status = resolveMemberStatus(booking, waiting, cancelledLocally);
  const started = session ? Date.parse(session.startAt) <= Date.now() : true;
  const cancellable = Boolean(
    session &&
    booking?.status === 'booked' &&
    !started &&
    session.status !== 'cancelled' &&
    !cancelledLocally,
  );
  // Null means no cutoff: every cancel before the start refunds the credit.
  const cancelCutoffMinutes = settingsQuery.data?.memberCancelCutoffMinutes ?? null;
  const lateCancel = Boolean(
    session &&
    cancelCutoffMinutes !== null &&
    Date.now() >= Date.parse(session.startAt) - cancelCutoffMinutes * 60_000,
  );
  const hasSeat = Boolean(
    booking && (booking.status === 'booked' || booking.status === 'attended'),
  );
  const canAct = Boolean(
    session && !started && session.status !== 'cancelled' && !hasSeat && !waiting,
  );
  const full = (session?.availableSpots ?? 0) <= 0;
  const canBook = canAct && !full;
  const canJoinWaitlist = canAct && full;

  const category = session?.activity?.category ?? activity?.category ?? 'other';
  const activityLabel = session?.activity?.name ?? activity?.name ?? null;
  const activityName = activityLabel ?? 'Clase';
  const accent = session?.activity?.color ?? activity?.color ?? CATEGORY_COLORS[category];
  const icon = session?.activity?.icon ?? activity?.icon ?? ACTIVITY_CATEGORY_ICONS[category];
  const credits = activity
    ? (activity.creditCost ?? settingsQuery.data?.creditsPerClass ?? null)
    : null;
  const actionSummary = session
    ? [
        credits != null ? describeCredits(credits) : null,
        describeAvailability(session.availableSpots, session.waitingCount),
      ]
        .filter(Boolean)
        .join(' · ')
    : null;

  const notFound = sessionQuery.error instanceof ApiError && sessionQuery.error.status === 404;

  const handleConfirmCancel = () => {
    if (!booking) {
      return;
    }
    cancelMutation.mutate(
      { bookingId: booking.id, sessionId: booking.sessionId },
      {
        onSuccess: () => {
          setConfirmOpen(false);
          setCancelledLocally(true);
          setToast({ severity: 'success', message: 'Reserva cancelada.' });
        },
        onError: (error) => {
          setConfirmOpen(false);
          setToast({ severity: 'error', message: describeMutationError(error) });
        },
      },
    );
  };

  const handleBook = () => {
    if (!session) {
      return;
    }
    bookMutation.mutate(session.id, {
      onSuccess: () => {
        setCancelledLocally(false);
        setToast({ severity: 'success', message: 'Reserva confirmada. ¡Nos vemos allí!' });
        void sessionQuery.refetch();
      },
      onError: (error) => setToast({ severity: 'error', message: describeMutationError(error) }),
    });
  };

  const handleJoinWaitlist = () => {
    if (!session) {
      return;
    }
    waitlistMutation.mutate(session.id, {
      onSuccess: (result) => {
        setToast({
          severity: 'success',
          message: `Estás en el puesto #${result.position} de la lista de espera.`,
        });
        void sessionQuery.refetch();
      },
      onError: (error) => setToast({ severity: 'error', message: describeMutationError(error) }),
    });
  };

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
        onClick={() => navigate(-1)}
        sx={{ alignSelf: 'flex-start', px: 0.5, minHeight: 44 }}
      >
        {BACK_TO_CLASSES}
      </Button>

      {notFound ? (
        <Paper
          elevation={0}
          data-testid="session-detail-not-found"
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
            No encontramos esta clase
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Puede que ya no exista o que se haya cancelado.
          </Typography>
          <Button variant="contained" sx={{ mt: 2 }} onClick={() => navigate(-1)}>
            {BACK_TO_CLASSES}
          </Button>
        </Paper>
      ) : sessionQuery.isError ? (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={() => void sessionQuery.refetch()}>
              Reintentar
            </Button>
          }
        >
          No pudimos cargar la clase.
        </Alert>
      ) : sessionQuery.isPending || !session ? (
        <Paper
          elevation={0}
          data-testid="session-detail-skeleton"
          sx={{ p: 2.5, border: 1, borderColor: 'divider', borderRadius: 3 }}
        >
          <Stack spacing={1.5}>
            <Skeleton variant="text" width="45%" height={36} />
            <Skeleton variant="text" width="35%" />
            <Skeleton variant="rounded" height={48} />
          </Stack>
        </Paper>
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
                {activityName}
              </Typography>
              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
                {session.activity || activity ? (
                  <Chip size="small" label={ACTIVITY_CATEGORY_LABELS[category]} />
                ) : null}
                {status ? (
                  <Chip
                    size="small"
                    color={status.color}
                    label={status.label}
                    sx={{ fontWeight: 600 }}
                  />
                ) : null}
              </Stack>
            </Stack>
          </Paper>

          <Paper
            elevation={0}
            component="section"
            aria-labelledby="session-coach-heading"
            sx={{
              p: 2.5,
              bgcolor: theme.tokens.color.surfaceContainerLow,
              border: 1,
              borderColor: 'divider',
              borderRadius: 3,
            }}
          >
            <Typography
              id="session-coach-heading"
              variant="subtitle2"
              color="text.secondary"
              sx={{ mb: 1.5 }}
            >
              Profesor
            </Typography>
            {session.coach ? (
              <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
                <Avatar
                  src={session.coach.avatarUrl ?? undefined}
                  alt=""
                  sx={{ width: 48, height: 48, fontWeight: 600 }}
                >
                  {session.coach.name.trim().charAt(0).toUpperCase() || '?'}
                </Avatar>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="subtitle1" sx={{ fontWeight: 600 }} noWrap>
                    {session.coach.name}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Coach de la clase
                  </Typography>
                </Box>
              </Stack>
            ) : (
              <Stack
                direction="row"
                spacing={1}
                sx={{ alignItems: 'center', color: 'text.secondary' }}
              >
                <MaterialSymbol name="person" size={24} />
                <Typography variant="body2">Coach por confirmar</Typography>
              </Stack>
            )}
          </Paper>

          <Paper
            elevation={0}
            component="section"
            aria-labelledby="session-details-heading"
            sx={{
              p: 2.5,
              bgcolor: theme.tokens.color.surfaceContainerLow,
              border: 1,
              borderColor: 'divider',
              borderRadius: 3,
            }}
          >
            <Typography
              id="session-details-heading"
              variant="subtitle2"
              color="text.secondary"
              sx={{ mb: 1.5 }}
            >
              Detalles
            </Typography>
            <Stack spacing={1.5}>
              {activity?.description ? (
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
                  icon="calendar_month"
                  label="Fecha"
                  value={formatSessionDate(session.startAt, session.timezone)}
                />
                <InfoItem
                  icon="schedule"
                  label="Horario"
                  value={`${formatSessionClock(session.startAt, session.timezone)} – ${formatSessionClock(
                    session.endAt,
                    session.timezone,
                  )}`}
                />
                <InfoItem icon="timer" label="Duración" value={`${durationMinutes(session)} min`} />
                <InfoItem
                  icon="groups"
                  label="Ocupación"
                  value={`${session.bookedCount} de ${session.capacity} lugares`}
                />
                <InfoItem
                  icon="event_seat"
                  label="Disponibilidad"
                  value={describeAvailability(session.availableSpots, session.waitingCount)}
                />
                {credits != null ? (
                  <InfoItem icon="toll" label="Créditos" value={describeCredits(credits)} />
                ) : null}
              </Box>
            </Stack>
          </Paper>

          <Paper
            elevation={0}
            component="section"
            aria-labelledby="session-booking-heading"
            sx={{
              p: 2.5,
              bgcolor: theme.tokens.color.surfaceContainerLow,
              border: 1,
              borderColor: 'divider',
              borderRadius: 3,
            }}
          >
            <Typography
              id="session-booking-heading"
              variant="subtitle2"
              color="text.secondary"
              sx={{ mb: 1 }}
            >
              Tu reserva
            </Typography>
            {actionSummary ? (
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                {actionSummary}
              </Typography>
            ) : null}
            {cancellable ? (
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                {lateCancel
                  ? 'Ya pasó el plazo: si cancelas ahora, el lugar queda libre pero el crédito no se devuelve.'
                  : cancelCutoffMinutes === null
                    ? 'Si cancelas antes de que empiece la clase, recuperas tu crédito.'
                    : `Si cancelas antes de ${describeCutoff(cancelCutoffMinutes)} de la clase, recuperas tu crédito.`}
              </Typography>
            ) : null}
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ gap: 1.5 }}>
              {cancellable ? (
                <Button
                  variant="contained"
                  color="error"
                  startIcon={<MaterialSymbol name="event_busy" size={18} />}
                  onClick={() => setConfirmOpen(true)}
                  sx={{ minHeight: 44 }}
                >
                  Cancelar reserva
                </Button>
              ) : null}
              {canBook ? (
                <Button
                  variant="contained"
                  startIcon={<MaterialSymbol name="event_available" size={18} />}
                  onClick={handleBook}
                  disabled={bookMutation.isPending}
                  sx={{ minHeight: 44 }}
                >
                  {bookMutation.isPending ? 'Reservando…' : 'Reservar'}
                </Button>
              ) : null}
              {canJoinWaitlist ? (
                <Button
                  variant="outlined"
                  startIcon={<MaterialSymbol name="hourglass_empty" size={18} />}
                  onClick={handleJoinWaitlist}
                  disabled={waitlistMutation.isPending}
                  sx={{ minHeight: 44 }}
                >
                  {waitlistMutation.isPending ? 'Uniéndote…' : 'Unirse a la lista de espera'}
                </Button>
              ) : null}
              <Button variant="outlined" onClick={() => navigate(-1)} sx={{ minHeight: 44 }}>
                {BACK_TO_CLASSES}
              </Button>
            </Stack>
          </Paper>
        </>
      )}

      <BottomSheet
        open={confirmOpen}
        title="Cancelar reserva"
        onClose={() => setConfirmOpen(false)}
        closeDisabled={cancelMutation.isPending}
        footer={
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
            <Button onClick={() => setConfirmOpen(false)} disabled={cancelMutation.isPending}>
              Volver
            </Button>
            <Button
              color="error"
              variant="contained"
              onClick={handleConfirmCancel}
              disabled={cancelMutation.isPending}
            >
              {cancelMutation.isPending ? 'Cancelando…' : 'Sí, cancelar'}
            </Button>
          </Box>
        }
      >
        <Typography variant="body2">
          ¿Seguro que quieres cancelar tu reserva para {activityLabel ?? 'esta clase'}? El lugar
          quedará libre para otro miembro.
          {lateCancel
            ? ' Ya pasó el plazo, así que el crédito no se devolverá.'
            : ' Recuperarás tu crédito.'}
        </Typography>
      </BottomSheet>

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Box>
  );
}
