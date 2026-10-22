import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { ToastMessage } from '../../../components/ui/Toast';
import { ApiError } from '../../../lib/api-client';
import { useMarkAttendance, useSessionRoster } from '../../bookings/hooks';
import type { AttendanceStatus } from '../../bookings/api';
import type { Booking, BookingStatus } from '../../bookings/types';
import type { MemberSummary } from '../../users/types';
import { useSessionWaitlist } from '../../waitlist/hooks';
import type { WaitlistEntry } from '../../waitlist/types';
import { DataTable, type DataTableColumn } from './DataTable';
import { QueryStateBoundary } from './QueryStateBoundary';
import { StatusChip, type StatusTone } from './StatusChip';

export interface SessionRosterProps {
  readonly sessionId: string;
  readonly onFeedback: (toast: ToastMessage) => void;
}

const STATUS: Record<BookingStatus, { label: string; tone: StatusTone }> = {
  booked: { label: 'Reservada', tone: 'info' },
  attended: { label: 'Asistió', tone: 'success' },
  no_show: { label: 'No asistió', tone: 'error' },
  cancelled: { label: 'Cancelada', tone: 'default' },
};

/** Roster identity is resolved server-side; writes intentionally omit it. */
function MemberCell({ member }: { readonly member?: MemberSummary | null }) {
  return (
    <Stack>
      <Typography variant="body2" sx={{ fontWeight: 600 }}>
        {member?.name ?? 'Socio desconocido'}
      </Typography>
      <Typography variant="caption" color="text.secondary">
        {member?.email ?? 'Identidad no disponible'}
      </Typography>
    </Stack>
  );
}

function attendanceError(error: unknown): string {
  if (error instanceof ApiError && error.code === 'SESSION_NOT_STARTED') {
    return 'La asistencia aún no está abierta. El registro se habilita poco antes de que comience la sesión.';
  }
  return error instanceof Error && error.message
    ? error.message
    : 'No se pudo actualizar la asistencia. Inténtalo de nuevo.';
}

/**
 * Shared staff roster: booked members with identity, attendance actions, and
 * the FIFO waitlist. Attendance is optimistic and rolls back on failure, so a
 * `409 SESSION_NOT_STARTED` never changes the visible booking.
 */
export function SessionRoster({ sessionId, onFeedback }: SessionRosterProps) {
  const rosterQuery = useSessionRoster(sessionId);
  const waitlistQuery = useSessionWaitlist(sessionId);
  const attendance = useMarkAttendance();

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

  const bookedColumns: readonly DataTableColumn<Booking>[] = [
    { id: 'member', header: 'Socio', render: (booking) => <MemberCell member={booking.member} /> },
    {
      id: 'status',
      header: 'Asistencia',
      render: (booking) => (
        <StatusChip label={STATUS[booking.status].label} tone={STATUS[booking.status].tone} />
      ),
    },
    {
      id: 'actions',
      header: 'Acciones',
      align: 'right',
      render: (booking) =>
        booking.status === 'booked' ? (
          <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
            <Button
              size="small"
              disabled={attendance.isPending}
              onClick={() => void mark(booking.id, 'attended')}
            >
              Registrar ingreso
            </Button>
            <Button
              size="small"
              color="error"
              disabled={attendance.isPending}
              onClick={() => void mark(booking.id, 'no_show')}
            >
              Marcar ausente
            </Button>
          </Stack>
        ) : null,
    },
  ];

  const waitlistColumns: readonly DataTableColumn<WaitlistEntry>[] = [
    {
      id: 'position',
      header: 'Puesto',
      align: 'right',
      render: (entry) => (entry.position !== undefined ? `#${entry.position}` : '—'),
    },
    { id: 'member', header: 'Socio', render: (entry) => <MemberCell member={entry.member} /> },
    {
      id: 'status',
      header: 'Estado',
      render: () => <StatusChip label="En espera" tone="warning" />,
    },
  ];

  return (
    <Stack spacing={2}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline' }}>
        <Typography variant="subtitle1">Asistentes</Typography>
        <Typography variant="caption" color="text.secondary">
          {bookings.length} {bookings.length === 1 ? 'reservado' : 'reservados'}
        </Typography>
      </Stack>

      <QueryStateBoundary
        isLoading={rosterQuery.isLoading}
        error={rosterQuery.error}
        onRetry={() => void rosterQuery.refetch()}
      >
        <DataTable
          label="Inscriptos de la sesión"
          columns={bookedColumns}
          rows={bookings}
          getRowKey={(booking) => booking.id}
          emptyMessage="Aún no hay socios con reserva."
        />
      </QueryStateBoundary>

      <Typography variant="subtitle2">Lista de espera</Typography>
      <QueryStateBoundary
        isLoading={waitlistQuery.isLoading}
        error={waitlistQuery.error}
        onRetry={() => void waitlistQuery.refetch()}
      >
        <DataTable
          label="Lista de espera de la sesión"
          columns={waitlistColumns}
          rows={waitlist}
          getRowKey={(entry) => entry.id}
          emptyMessage="Nadie está esperando esta sesión."
        />
      </QueryStateBoundary>
    </Stack>
  );
}
