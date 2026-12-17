import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { useState } from 'react';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import type { ToastMessage } from '../../../components/ui/Toast';
import { ApiError } from '../../../lib/api-client';
import { useMarkAttendance, useRemoveFromSession, useSessionRoster } from '../../bookings/hooks';
import type { AttendanceStatus } from '../../bookings/api';
import type { Booking, BookingStatus } from '../../bookings/types';
import type { MemberSummary } from '../../users/types';
import { useSettings } from '../../settings/hooks';
import { useSessionWaitlist } from '../../waitlist/hooks';
import type { WaitlistEntry } from '../../waitlist/types';
import {
  DEFAULT_CHECK_IN_GRACE_MINUTES,
  checkInHint,
  checkInWindowState,
  useNow,
} from '../lib/check-in-window';
import { ConfirmDialog } from './ConfirmDialog';
import { QueryStateBoundary } from './QueryStateBoundary';
import { StatusChip, type StatusTone } from './StatusChip';

export interface SessionRosterProps {
  readonly sessionId: string;
  /** Session window used to derive whether check-in is open. */
  readonly startAt: string;
  readonly endAt: string;
  /** Optional explicit grace; otherwise the roster reads tenant settings. */
  readonly checkInGraceMinutes?: number;
  readonly onFeedback: (toast: ToastMessage) => void;
  /** Label for the attended action; the coach console keeps the default. */
  readonly attendedLabel?: string;
  /** Free seats left; when provided the desk shows a capacity notice. */
  readonly availableSpots?: number;
  /** Reception/admin action rendered in the roster header to add a member. */
  readonly onAddMember?: () => void;
}

const STATUS: Record<BookingStatus, { label: string; tone: StatusTone }> = {
  booked: { label: 'Reservada', tone: 'info' },
  attended: { label: 'Asistió', tone: 'success' },
  no_show: { label: 'No asistió', tone: 'error' },
  cancelled: { label: 'Cancelada', tone: 'default' },
};

function initialOf(name: string | null | undefined): string {
  return name?.trim().charAt(0).toUpperCase() || '?';
}

function attendanceError(error: unknown): string {
  if (error instanceof ApiError && error.code === 'SESSION_NOT_STARTED') {
    return 'La asistencia aún no está abierta. El registro se habilita poco antes de que comience la sesión.';
  }
  return error instanceof Error && error.message
    ? error.message
    : 'No se pudo actualizar la asistencia. Inténtalo de nuevo.';
}

function memberName(member: MemberSummary | null | undefined): string {
  return member?.name ?? 'Socio desconocido';
}

/** Confirmation copy that states exactly how many credits come back. */
function removalDescription(booking: Booking): string {
  const credits = booking.creditsUsed ?? 0;
  const refund =
    credits > 0
      ? `Se ${credits === 1 ? 'le devolverá 1 crédito' : `le devolverán ${credits} créditos`} de su pase.`
      : 'No se descontará ningún crédito.';
  return `Vas a quitar a ${memberName(booking.member)} de la clase. ${refund}`;
}

function removalError(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : 'No se pudo quitar al socio. Inténtalo de nuevo.';
}

/**
 * Exact enrolment instant in the gym's zone, to the second, so staff can see
 * who booked first when a waitlist or a dispute depends on it.
 */
export function formatBookedAt(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'short',
    timeStyle: 'medium',
    hourCycle: 'h23',
    timeZone,
  }).format(new Date(iso));
}

interface RosterCardProps {
  readonly booking: Booking;
  readonly timeZone: string;
  readonly pending: boolean;
  readonly removePending: boolean;
  readonly checkInDisabled: boolean;
  readonly attendedLabel: string;
  readonly onMark: (bookingId: string, status: AttendanceStatus) => void;
  readonly onRemove: (booking: Booking) => void;
}

/** One booked member as a touch card; actions disappear once attendance is set. */
function RosterCard({
  booking,
  timeZone,
  pending,
  removePending,
  checkInDisabled,
  attendedLabel,
  onMark,
  onRemove,
}: RosterCardProps) {
  const theme = useTheme();
  const { color } = theme.tokens;
  const status = STATUS[booking.status];
  const name = memberName(booking.member);

  return (
    <Card sx={{ bgcolor: color.surfaceContainerLow }}>
      <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1.5}
          sx={{ alignItems: { xs: 'stretch', sm: 'center' }, justifyContent: 'space-between' }}
        >
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
            <Avatar
              aria-hidden
              sx={{
                width: 40,
                height: 40,
                fontWeight: 700,
                color: color.primaryContainer,
                bgcolor: alpha(color.primaryContainer, 0.14),
                border: `1px solid ${alpha(color.primaryContainer, 0.35)}`,
              }}
            >
              {initialOf(booking.member?.name)}
            </Avatar>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="subtitle2" noWrap sx={{ fontWeight: 700 }}>
                {name}
              </Typography>
              <Typography variant="caption" color="text.secondary" noWrap component="p">
                {booking.member?.email ?? 'Identidad no disponible'}
              </Typography>
              <Typography variant="caption" color="text.secondary" noWrap component="p">
                Anotado el {formatBookedAt(booking.bookedAt, timeZone)}
              </Typography>
            </Box>
          </Stack>

          <Stack
            direction="row"
            spacing={1}
            sx={{ alignItems: 'center', flexWrap: 'wrap', flexShrink: 0 }}
          >
            {booking.medicalAlert ? (
              <Tooltip title="Tiene condiciones o alergias registradas">
                <Chip size="small" color="warning" variant="outlined" label="Ficha médica" />
              </Tooltip>
            ) : null}
            <StatusChip label={status.label} tone={status.tone} />
            {booking.status === 'booked' ? (
              <>
                <Stack
                  role="group"
                  aria-label="Check-in"
                  direction="row"
                  spacing={1}
                  sx={{ alignItems: 'center', flexWrap: 'wrap' }}
                >
                  <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                    Check-in
                  </Typography>
                  <Button
                    size="small"
                    variant="contained"
                    disabled={pending || checkInDisabled}
                    onClick={() => onMark(booking.id, 'attended')}
                    startIcon={<MaterialSymbol name="how_to_reg" size={16} />}
                    sx={{ minHeight: 44 }}
                  >
                    {attendedLabel}
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    color="error"
                    disabled={pending || checkInDisabled}
                    onClick={() => onMark(booking.id, 'no_show')}
                    sx={{ minHeight: 44 }}
                  >
                    Ausente
                  </Button>
                </Stack>
                <Button
                  size="small"
                  variant="text"
                  color="error"
                  disabled={removePending}
                  onClick={() => onRemove(booking)}
                  startIcon={<MaterialSymbol name="person_remove" size={16} />}
                  sx={{ minHeight: 44 }}
                >
                  Quitar de la clase
                </Button>
              </>
            ) : null}
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}

/**
 * Shared staff roster: booked members with identity, attendance actions, and
 * the FIFO waitlist. Attendance is optimistic and rolls back on failure, so a
 * `409 SESSION_NOT_STARTED` never changes the visible booking.
 */
export function SessionRoster({
  sessionId,
  startAt,
  endAt,
  checkInGraceMinutes,
  onFeedback,
  attendedLabel = 'Presente',
  availableSpots,
  onAddMember,
}: SessionRosterProps) {
  const theme = useTheme();
  const { color } = theme.tokens;
  const rosterQuery = useSessionRoster(sessionId);
  const waitlistQuery = useSessionWaitlist(sessionId);
  const attendance = useMarkAttendance();
  const removal = useRemoveFromSession();
  const [removeTarget, setRemoveTarget] = useState<Booking | null>(null);
  // Coaches cannot always read tenant settings; the backend stays authoritative.
  const settingsQuery = useSettings();
  const now = useNow();
  const rosterTimeZone =
    settingsQuery.data?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const grace =
    checkInGraceMinutes ??
    settingsQuery.data?.checkInGraceMinutes ??
    DEFAULT_CHECK_IN_GRACE_MINUTES;
  const windowState = checkInWindowState({ startAt, endAt }, now, grace);
  const hint = checkInHint(windowState);

  const bookings = rosterQuery.data ?? [];
  const waitlist = waitlistQuery.data ?? [];

  const mark = async (bookingId: string, status: AttendanceStatus) => {
    try {
      await attendance.mutateAsync({ sessionId, bookingId, status });
      onFeedback({
        message: status === 'attended' ? 'Ingreso registrado.' : 'Socio marcado como ausente.',
        severity: 'success',
      });
    } catch (error) {
      onFeedback({ message: attendanceError(error), severity: 'warning' });
    }
  };

  const confirmRemoval = async () => {
    if (!removeTarget) return;
    try {
      await removal.mutateAsync({ sessionId, bookingId: removeTarget.id });
      setRemoveTarget(null);
      onFeedback({ message: 'Socio quitado de la clase.', severity: 'success' });
    } catch (error) {
      onFeedback({ message: removalError(error), severity: 'warning' });
    }
  };

  const closeRemoval = () => {
    setRemoveTarget(null);
    removal.reset();
  };

  return (
    <Stack spacing={2.5}>
      <Box component="section" aria-label="Inscriptos de la sesión">
        <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline', mb: 1 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
            Asistentes
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {bookings.length} {bookings.length === 1 ? 'reservado' : 'reservados'}
          </Typography>
          {onAddMember ? (
            <Button
              size="small"
              variant="outlined"
              onClick={onAddMember}
              startIcon={<MaterialSymbol name="person_add" size={16} />}
              sx={{ ml: 'auto', alignSelf: 'center' }}
            >
              Anotar
            </Button>
          ) : null}
        </Stack>

        {hint ? (
          <Alert
            severity={windowState === 'closed' ? 'warning' : 'info'}
            icon={
              <MaterialSymbol
                name={windowState === 'closed' ? 'lock_clock' : 'schedule'}
                size={18}
              />
            }
            sx={{
              mb: 1.5,
              alignItems: 'center',
              bgcolor: alpha(color.surfaceContainerHigh, 0.7),
              border: `1px solid ${alpha(color.outlineVariant, 0.5)}`,
              color: 'text.secondary',
            }}
          >
            {hint}
          </Alert>
        ) : null}

        {availableSpots === undefined ? null : (
          <Alert
            severity="info"
            icon={false}
            sx={{
              mb: 1.5,
              py: 0.5,
              bgcolor: alpha(color.primaryContainer, 0.08),
              border: `1px solid ${alpha(color.primaryContainer, 0.24)}`,
              color: 'text.secondary',
            }}
          >
            {availableSpots > 0
              ? `Quedan ${availableSpots} ${availableSpots === 1 ? 'cupo libre' : 'cupos libres'} para esta sesión.`
              : 'No quedan cupos libres para esta sesión.'}
          </Alert>
        )}

        <QueryStateBoundary
          isLoading={rosterQuery.isLoading}
          error={rosterQuery.error}
          isEmpty={bookings.length === 0}
          emptyMessage="Aún no hay socios con reserva."
          onRetry={() => void rosterQuery.refetch()}
        >
          <Stack spacing={1}>
            {bookings.map((booking) => (
              <RosterCard
                key={booking.id}
                booking={booking}
                timeZone={rosterTimeZone}
                pending={attendance.isPending}
                removePending={removal.isPending}
                checkInDisabled={windowState !== 'open'}
                attendedLabel={attendedLabel}
                onMark={(bookingId, status) => void mark(bookingId, status)}
                onRemove={setRemoveTarget}
              />
            ))}
          </Stack>
        </QueryStateBoundary>
      </Box>

      <Box component="section" aria-label="Lista de espera de la sesión">
        <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline', mb: 1 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
            Lista de espera
          </Typography>
          {waitlist.length > 0 ? (
            <Typography variant="caption" color="text.secondary">
              {waitlist.length} en espera
            </Typography>
          ) : null}
        </Stack>

        <QueryStateBoundary
          isLoading={waitlistQuery.isLoading}
          error={waitlistQuery.error}
          isEmpty={waitlist.length === 0}
          emptyMessage="Nadie está esperando esta sesión."
          onRetry={() => void waitlistQuery.refetch()}
        >
          <Card sx={{ bgcolor: color.surfaceContainerLow }}>
            <CardContent sx={{ p: 0, '&:last-child': { pb: 0 } }}>
              <Stack divider={<Divider flexItem />}>
                {waitlist.map((entry: WaitlistEntry) => (
                  <Stack
                    key={entry.id}
                    direction="row"
                    spacing={1.5}
                    sx={{ alignItems: 'center', px: 1.5, py: 1.25 }}
                  >
                    <Box
                      sx={{
                        minWidth: 36,
                        height: 28,
                        px: 0.75,
                        borderRadius: 999,
                        display: 'grid',
                        placeItems: 'center',
                        fontFamily: theme.tokens.font.headline,
                        fontSize: 12,
                        fontWeight: 700,
                        color: color.primaryContainer,
                        bgcolor: alpha(color.primaryContainer, 0.12),
                      }}
                    >
                      {entry.position !== undefined ? `#${entry.position}` : '—'}
                    </Box>
                    <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                      <Typography variant="subtitle2" noWrap sx={{ fontWeight: 600 }}>
                        {memberName(entry.member)}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" noWrap component="p">
                        {entry.member?.email ?? 'Identidad no disponible'}
                      </Typography>
                    </Box>
                    <StatusChip label="En espera" tone="warning" />
                  </Stack>
                ))}
              </Stack>
            </CardContent>
          </Card>
        </QueryStateBoundary>
      </Box>

      <ConfirmDialog
        open={removeTarget !== null}
        title="Quitar de la clase"
        description={removeTarget ? removalDescription(removeTarget) : ''}
        confirmLabel="Quitar"
        isSubmitting={removal.isPending}
        error={removal.error ? removalError(removal.error) : null}
        onConfirm={() => void confirmRemoval()}
        onClose={closeRemoval}
      />
    </Stack>
  );
}
