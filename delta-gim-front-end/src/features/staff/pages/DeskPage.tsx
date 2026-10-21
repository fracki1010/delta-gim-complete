import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { Toast, type ToastMessage } from '../../../components/ui/Toast';
import { ApiError } from '../../../lib/api-client';
import { useActivities } from '../../activities/hooks';
import { roleLabel } from '../../auth/roles';
import { useAgenda } from '../../sessions/hooks';
import type { Session } from '../../sessions/types';
import { useUsers } from '../../users/hooks';
import type { UserSummary } from '../../users/types';
import { DataTable, type DataTableColumn } from '../components/DataTable';
import { ForbiddenState } from '../components/ForbiddenState';
import { QueryStateBoundary } from '../components/QueryStateBoundary';
import { SessionRoster } from '../components/SessionRoster';
import { StatusChip } from '../components/StatusChip';
import { formatSessionTime, todayKey } from '../lib/agenda';

const MIN_SEARCH_LENGTH = 2;

function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}

interface DeskSessionCardProps {
  readonly session: Session;
  readonly activityName: string;
  readonly coachName: string | null;
  readonly selected: boolean;
  readonly onSelect: () => void;
}

function DeskSessionCard({
  session,
  activityName,
  coachName,
  selected,
  onSelect,
}: DeskSessionCardProps) {
  return (
    <Card variant="outlined" sx={{ borderColor: selected ? 'primary.main' : undefined }}>
      <CardActionArea onClick={onSelect} aria-pressed={selected}>
        <CardContent sx={{ py: 1.25, '&:last-child': { pb: 1.25 } }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Typography variant="subtitle2" sx={{ flexGrow: 1, fontWeight: 600 }} noWrap>
              {activityName}
            </Typography>
            {session.status === 'cancelled' ? <StatusChip label="Cancelled" tone="error" /> : null}
          </Stack>
          <Typography variant="body2" color="text.secondary">
            {formatSessionTime(session.startAt, session.timezone)} · {session.bookedCount}/
            {session.capacity} booked · {session.availableSpots} left
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {coachName ?? 'No coach assigned'}
          </Typography>
        </CardContent>
      </CardActionArea>
    </Card>
  );
}

/** Reception workspace: today's rail, member lookup, inline roster and check-in. */
export function DeskPage() {
  const [today] = useState(todayKey);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const sessionsQuery = useAgenda(today, today, { includeCancelled: true });
  const activitiesQuery = useActivities(true);
  const coachesQuery = useUsers({ roles: ['coach'], limit: 50 });
  const lookupQuery = useUsers(
    { search, roles: ['member'], limit: 20 },
    search.trim().length >= MIN_SEARCH_LENGTH,
  );

  const sessions = sessionsQuery.data ?? [];
  const selected = sessions.find((session) => session.id === selectedId) ?? null;
  const activityNames = new Map((activitiesQuery.data ?? []).map((item) => [item.id, item.name]));
  const coachNames = new Map((coachesQuery.data ?? []).map((coach) => [coach.id, coach.name]));
  // Inactive accounts are not useful at the desk; the server already scopes tenants.
  const matches = (lookupQuery.data ?? []).filter((user) => user.status === 'active');

  if (isForbidden(sessionsQuery.error) || isForbidden(lookupQuery.error)) {
    return (
      <ForbiddenState
        onRetry={() => {
          void sessionsQuery.refetch();
          void lookupQuery.refetch();
        }}
      />
    );
  }

  const lookupColumns: readonly DataTableColumn<UserSummary>[] = [
    {
      id: 'name',
      header: 'Name',
      render: (user) => (
        <Stack>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {user.name}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {user.email}
          </Typography>
        </Stack>
      ),
    },
    {
      id: 'roles',
      header: 'Roles',
      render: (user) => user.roles.map((role) => roleLabel(role)).join(', '),
    },
  ];

  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="h4" component="h1">
          Desk
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Today's sessions, member lookup, and check-in.
        </Typography>
      </Box>

      <Box
        sx={{
          display: 'grid',
          gap: 2,
          gridTemplateColumns: { xs: '1fr', md: '320px 1fr' },
          alignItems: 'start',
        }}
      >
        <Box>
          <Typography variant="subtitle1" sx={{ mb: 1 }}>
            Today
          </Typography>
          <QueryStateBoundary
            isLoading={sessionsQuery.isLoading}
            error={sessionsQuery.error}
            onRetry={() => void sessionsQuery.refetch()}
          >
            {sessions.length === 0 ? (
              <Alert severity="info">No sessions scheduled today.</Alert>
            ) : (
              <Stack spacing={1}>
                {sessions.map((session) => (
                  <DeskSessionCard
                    key={session.id}
                    session={session}
                    activityName={activityNames.get(session.activityId) ?? 'Unnamed activity'}
                    coachName={coachNames.get(session.coachId ?? '') ?? null}
                    selected={session.id === selectedId}
                    onSelect={() => setSelectedId(session.id)}
                  />
                ))}
              </Stack>
            )}
          </QueryStateBoundary>
        </Box>

        <Stack spacing={2}>
          <Box>
            <Typography variant="subtitle1" sx={{ mb: 1 }}>
              Member lookup
            </Typography>
            <TextField
              label="Find a member"
              placeholder="Name or email"
              size="small"
              fullWidth
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <Box sx={{ mt: 1.5 }}>
              {search.trim().length < MIN_SEARCH_LENGTH ? (
                <Alert severity="info">Type at least two characters to search.</Alert>
              ) : (
                <QueryStateBoundary
                  isLoading={lookupQuery.isLoading}
                  error={lookupQuery.error}
                  isEmpty={matches.length === 0}
                  emptyMessage="No members match that search."
                  onRetry={() => void lookupQuery.refetch()}
                >
                  <DataTable
                    label="Member lookup"
                    columns={lookupColumns}
                    rows={matches}
                    getRowKey={(user) => user.id}
                    emptyMessage="No members match that search."
                  />
                </QueryStateBoundary>
              )}
            </Box>
          </Box>

          <Box>
            <Typography variant="subtitle1" sx={{ mb: 1 }}>
              Session roster
            </Typography>
            {selected ? (
              <Stack spacing={1}>
                <Typography variant="h6">
                  {activityNames.get(selected.activityId) ?? 'Session'}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {formatSessionTime(selected.startAt, selected.timezone)} · Coach{' '}
                  {coachNames.get(selected.coachId ?? '') ?? 'unassigned'} · {selected.bookedCount}/
                  {selected.capacity} booked · {selected.availableSpots} left
                </Typography>
                <SessionRoster sessionId={selected.id} onFeedback={setToast} />
              </Stack>
            ) : (
              <Alert severity="info">Select a session to view its roster.</Alert>
            )}
          </Box>
        </Stack>
      </Box>

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Stack>
  );
}
