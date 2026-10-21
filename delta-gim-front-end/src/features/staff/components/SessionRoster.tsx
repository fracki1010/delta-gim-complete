import Alert from '@mui/material/Alert';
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
  booked: { label: 'Booked', tone: 'info' },
  attended: { label: 'Attended', tone: 'success' },
  no_show: { label: 'No-show', tone: 'error' },
  cancelled: { label: 'Cancelled', tone: 'default' },
};

/** Roster identity is resolved server-side; writes intentionally omit it. */
function MemberCell({ member }: { readonly member?: MemberSummary | null }) {
  return (
    <Stack>
      <Typography variant="body2" sx={{ fontWeight: 600 }}>
        {member?.name ?? 'Unknown member'}
      </Typography>
      <Typography variant="caption" color="text.secondary">
        {member?.email ?? 'Identity unavailable'}
      </Typography>
    </Stack>
  );
}

function attendanceError(error: unknown): string {
  if (error instanceof ApiError && error.code === 'SESSION_NOT_STARTED') {
    return 'Attendance is not open yet. Check-in opens shortly before the session starts.';
  }
  return error instanceof Error && error.message
    ? error.message
    : 'Could not update attendance. Try again.';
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
        message: status === 'attended' ? 'Member checked in.' : 'Member marked as no-show.',
        severity: 'success',
      });
    } catch (error) {
      onFeedback({ message: attendanceError(error), severity: 'warning' });
    }
  };

  const bookedColumns: readonly DataTableColumn<Booking>[] = [
    { id: 'member', header: 'Member', render: (booking) => <MemberCell member={booking.member} /> },
    {
      id: 'status',
      header: 'Attendance',
      render: (booking) => (
        <StatusChip label={STATUS[booking.status].label} tone={STATUS[booking.status].tone} />
      ),
    },
    {
      id: 'actions',
      header: 'Actions',
      align: 'right',
      render: (booking) =>
        booking.status === 'booked' ? (
          <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
            <Button
              size="small"
              disabled={attendance.isPending}
              onClick={() => void mark(booking.id, 'attended')}
            >
              Check in
            </Button>
            <Button
              size="small"
              color="error"
              disabled={attendance.isPending}
              onClick={() => void mark(booking.id, 'no_show')}
            >
              No show
            </Button>
          </Stack>
        ) : null,
    },
  ];

  const waitlistColumns: readonly DataTableColumn<WaitlistEntry>[] = [
    {
      id: 'position',
      header: 'Position',
      align: 'right',
      render: (entry) => (entry.position !== undefined ? `#${entry.position}` : '—'),
    },
    { id: 'member', header: 'Member', render: (entry) => <MemberCell member={entry.member} /> },
    { id: 'status', header: 'Status', render: () => <StatusChip label="Waiting" tone="warning" /> },
  ];

  return (
    <Stack spacing={2}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline' }}>
        <Typography variant="subtitle1">Roster</Typography>
        <Typography variant="caption" color="text.secondary">
          {bookings.length} booked
        </Typography>
      </Stack>

      <QueryStateBoundary
        isLoading={rosterQuery.isLoading}
        error={rosterQuery.error}
        onRetry={() => void rosterQuery.refetch()}
      >
        <DataTable
          label="Session roster"
          columns={bookedColumns}
          rows={bookings}
          getRowKey={(booking) => booking.id}
          emptyMessage="No members booked yet."
        />
      </QueryStateBoundary>

      <Typography variant="subtitle2">Waitlist</Typography>
      <QueryStateBoundary
        isLoading={waitlistQuery.isLoading}
        error={waitlistQuery.error}
        onRetry={() => void waitlistQuery.refetch()}
      >
        <DataTable
          label="Session waitlist"
          columns={waitlistColumns}
          rows={waitlist}
          getRowKey={(entry) => entry.id}
          emptyMessage="No one is waiting for this session."
        />
      </QueryStateBoundary>
    </Stack>
  );
}
