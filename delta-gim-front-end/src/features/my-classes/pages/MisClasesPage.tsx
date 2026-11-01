import { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import CardActions from '@mui/material/CardActions';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import { useNavigate } from 'react-router';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { staggerDelay } from '../../../components/ui/motion';
import { Toast, describeMutationError } from '../../../components/ui/Toast';
import { memberContentMaxWidth } from '../../../layouts/memberContent';
import type { ToastMessage } from '../../../components/ui/Toast';
import { useActivities } from '../../activities/hooks';
import type { Activity } from '../../activities/types';
import { ClassCardSkeleton } from '../../booking/components/ClassCard';
import { CoachBadge } from '../../booking/components/CoachBadge';
import { addDaysToKey, startOfWeek } from '../../booking/lib/dates';
import { useMyBookings } from '../../bookings/hooks';
import { useAgenda } from '../../sessions/hooks';
import type { Session } from '../../sessions/types';
import { useLeaveWaitlist, useMyWaitlist } from '../../waitlist/hooks';
import type { WaitlistEntry } from '../../waitlist/types';

/** The agenda endpoint accepts at most 92 days; keep the window one day short. */
const AGENDA_WINDOW_DAYS = 91;

function formatWhen(session: Session): string {
  const start = new Date(session.startAt);
  const end = new Date(session.endAt);
  const day = new Intl.DateTimeFormat('es-AR', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: session.timezone,
  }).format(start);
  const time = new Intl.DateTimeFormat('es-AR', {
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: session.timezone,
  });
  return `${day} · ${time.format(start)} – ${time.format(end)}`;
}

/** Sort rows by the session start; rows without session data sink to the end. */
function startInstant(sessionId: string, sessionsById: Map<string, Session>): number {
  const session = sessionsById.get(sessionId);
  return session ? Date.parse(session.startAt) : Number.MAX_SAFE_INTEGER;
}

interface ClassRowProps {
  readonly session?: Session;
  readonly activity?: Activity;
  readonly statusLabel: string;
  /** Opens the class detail; destructive actions live inside it. */
  readonly onOpen?: () => void;
  /** Optional inline action (waitlist rows only). */
  readonly actionLabel?: string;
  readonly pendingLabel?: string;
  readonly pending?: boolean;
  readonly onAction?: () => void;
  /** CSS animation delay for the list entrance. */
  readonly entranceDelay?: string;
}

/** One booking or waitlist row with a single destructive action. */
function ClassRow({
  session,
  activity,
  statusLabel,
  actionLabel,
  pendingLabel,
  pending,
  onOpen,
  onAction,
  entranceDelay,
}: ClassRowProps) {
  const theme = useTheme();
  const title =
    session?.activity?.name ??
    activity?.name ??
    (session ? 'Clase' : 'Detalles de la clase no disponibles');

  const content = (
    <CardContent sx={{ pb: 1 }}>
      <Stack
        direction="row"
        spacing={1.5}
        sx={{ justifyContent: 'space-between', alignItems: 'flex-start' }}
      >
        <Stack spacing={0.5} sx={{ minWidth: 0 }}>
          <Typography variant="h6" component="h3" noWrap>
            {title}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {session ? formatWhen(session) : 'La hora aparecerá cuando se publique el horario.'}
          </Typography>
          <CoachBadge coach={session?.coach ?? null} />
        </Stack>
        <Chip size="small" label={statusLabel} sx={{ fontWeight: 600, flexShrink: 0 }} />
      </Stack>
    </CardContent>
  );

  return (
    <Card
      data-testid="my-class-card"
      elevation={0}
      className={entranceDelay ? 'stagger-enter' : undefined}
      style={entranceDelay ? { animationDelay: entranceDelay } : undefined}
      sx={{
        bgcolor: theme.tokens.color.surfaceContainerLow,
        border: 1,
        borderColor: 'divider',
      }}
    >
      {onOpen ? (
        <CardActionArea
          onClick={onOpen}
          aria-label={`Ver detalle de ${title}`}
          sx={{ textAlign: 'left', alignItems: 'stretch' }}
        >
          {content}
        </CardActionArea>
      ) : (
        content
      )}

      {onAction ? (
        <CardActions sx={{ px: 2, pt: 0, pb: 2 }}>
          <Button fullWidth size="small" variant="outlined" disabled={pending} onClick={onAction}>
            {pending ? pendingLabel : actionLabel}
          </Button>
        </CardActions>
      ) : null}
    </Card>
  );
}

/** Mis Clases: the member's active bookings and waitlist entries, with actions. */
export function MisClasesPage() {
  const theme = useTheme();
  const navigate = useNavigate();

  const windowStart = startOfWeek();
  const windowEnd = addDaysToKey(windowStart, AGENDA_WINDOW_DAYS);
  const agenda = useAgenda(windowStart, windowEnd);
  // Inactive templates keep their sessions readable in the member history.
  const activitiesQuery = useActivities(true);
  const bookingsQuery = useMyBookings();
  const waitlistQuery = useMyWaitlist();

  const leaveMutation = useLeaveWaitlist();
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const sessionsById = useMemo(
    () => new Map((agenda.data ?? []).map((session) => [session.id, session])),
    [agenda.data],
  );
  const activitiesById = useMemo(
    () => new Map((activitiesQuery.data ?? []).map((activity) => [activity.id, activity])),
    [activitiesQuery.data],
  );

  const bookings = useMemo(
    () =>
      (bookingsQuery.data ?? [])
        .filter((booking) => booking.status === 'booked')
        .sort(
          (left, right) =>
            startInstant(left.sessionId, sessionsById) -
            startInstant(right.sessionId, sessionsById),
        ),
    [bookingsQuery.data, sessionsById],
  );

  const waitlist = useMemo(
    () =>
      (waitlistQuery.data ?? [])
        .filter((entry) => entry.status === 'waiting')
        .sort(
          (left, right) =>
            startInstant(left.sessionId, sessionsById) -
            startInstant(right.sessionId, sessionsById),
        ),
    [waitlistQuery.data, sessionsById],
  );

  const leavingId = leaveMutation.isPending ? leaveMutation.variables : undefined;
  const showSkeletons = bookingsQuery.isPending || waitlistQuery.isPending;
  const showError = bookingsQuery.isError || waitlistQuery.isError;
  const isEmpty = !showSkeletons && !showError && bookings.length === 0 && waitlist.length === 0;

  const retry = () => {
    void Promise.all([
      bookingsQuery.refetch(),
      waitlistQuery.refetch(),
      agenda.refetch(),
      activitiesQuery.refetch(),
    ]);
  };

  const handleLeave = (entry: WaitlistEntry) => {
    leaveMutation.mutate(entry.id, {
      onSuccess: () => setToast({ severity: 'success', message: 'Saliste de la lista de espera.' }),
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
      <Box>
        <Typography variant="h5" component="h1">
          Mis Clases
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Tus próximas reservas y lista de espera.
        </Typography>
      </Box>

      {showError ? (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={retry}>
              Reintentar
            </Button>
          }
        >
          No pudimos cargar tus clases.
        </Alert>
      ) : showSkeletons ? (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
            gap: 1.5,
          }}
        >
          {[0, 1, 2].map((index) => (
            <ClassCardSkeleton key={index} />
          ))}
        </Box>
      ) : isEmpty ? (
        <Paper
          data-testid="my-classes-empty"
          elevation={0}
          sx={{
            p: 3,
            textAlign: 'center',
            bgcolor: theme.tokens.color.surfaceContainerLow,
            border: 1,
            borderColor: 'divider',
            borderRadius: 3,
          }}
        >
          <MaterialSymbol name="event_available" size={32} />
          <Typography variant="h6" sx={{ mt: 1 }}>
            Aún no tienes clases
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Reserva una clase desde la pestaña Reservar y aparecerá aquí.
          </Typography>
          <Button variant="contained" sx={{ mt: 2 }} onClick={() => navigate('/member')}>
            Reservar una clase
          </Button>
        </Paper>
      ) : (
        <>
          {bookings.length > 0 ? (
            <Box
              component="section"
              aria-label="Reservas"
              sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}
            >
              <Typography variant="h6" component="h2">
                Reservas
              </Typography>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
                  gap: 1.5,
                }}
              >
                {bookings.map((booking, index) => {
                  const session = sessionsById.get(booking.sessionId);
                  return (
                    <ClassRow
                      key={booking.id}
                      session={session}
                      activity={session ? activitiesById.get(session.activityId) : undefined}
                      statusLabel="Reservada"
                      onOpen={() => navigate(`/member/mis-clases/${booking.sessionId}`)}
                      entranceDelay={staggerDelay(index)}
                    />
                  );
                })}
              </Box>
            </Box>
          ) : null}

          {waitlist.length > 0 ? (
            <Box
              component="section"
              aria-label="Lista de espera"
              sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}
            >
              <Typography variant="h6" component="h2">
                Lista de espera
              </Typography>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
                  gap: 1.5,
                }}
              >
                {waitlist.map((entry, index) => {
                  const session = sessionsById.get(entry.sessionId);
                  return (
                    <ClassRow
                      key={entry.id}
                      session={session}
                      activity={session ? activitiesById.get(session.activityId) : undefined}
                      statusLabel="En espera"
                      actionLabel="Salir de la lista de espera"
                      pendingLabel="Saliendo…"
                      pending={leavingId === entry.id}
                      onOpen={() => navigate(`/member/mis-clases/${entry.sessionId}`)}
                      onAction={() => handleLeave(entry)}
                      entranceDelay={staggerDelay(index)}
                    />
                  );
                })}
              </Box>
            </Box>
          ) : null}
        </>
      )}

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Box>
  );
}
