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
            {session.status === 'cancelled' ? <StatusChip label="Cancelada" tone="error" /> : null}
          </Stack>
          <Typography variant="body2" color="text.secondary">
            {formatSessionTime(session.startAt, session.timezone)} · {session.bookedCount}/
            {session.capacity} reservados · {session.availableSpots} disponibles
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {coachName ?? 'Sin coach asignado'}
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
      header: 'Nombre',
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
          Recepción
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Sesiones de hoy, búsqueda de socios y registro de ingreso.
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
            Hoy
          </Typography>
          <QueryStateBoundary
            isLoading={sessionsQuery.isLoading}
            error={sessionsQuery.error}
            onRetry={() => void sessionsQuery.refetch()}
          >
            {sessions.length === 0 ? (
              <Alert severity="info">No hay sesiones programadas para hoy.</Alert>
            ) : (
              <Stack spacing={1}>
                {sessions.map((session) => (
                  <DeskSessionCard
                    key={session.id}
                    session={session}
                    activityName={activityNames.get(session.activityId) ?? 'Actividad sin nombre'}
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
              Búsqueda de socios
            </Typography>
            <TextField
              label="Buscar un socio"
              placeholder="Nombre o correo"
              size="small"
              fullWidth
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <Box sx={{ mt: 1.5 }}>
              {search.trim().length < MIN_SEARCH_LENGTH ? (
                <Alert severity="info">Escribe al menos dos caracteres para buscar.</Alert>
              ) : (
                <QueryStateBoundary
                  isLoading={lookupQuery.isLoading}
                  error={lookupQuery.error}
                  isEmpty={matches.length === 0}
                  emptyMessage="Ningún socio coincide con la búsqueda."
                  onRetry={() => void lookupQuery.refetch()}
                >
                  <DataTable
                    label="Búsqueda de socios"
                    columns={lookupColumns}
                    rows={matches}
                    getRowKey={(user) => user.id}
                    emptyMessage="Ningún socio coincide con la búsqueda."
                  />
                </QueryStateBoundary>
              )}
            </Box>
          </Box>

          <Box>
            <Typography variant="subtitle1" sx={{ mb: 1 }}>
              Inscriptos de la sesión
            </Typography>
            {selected ? (
              <Stack spacing={1}>
                <Typography variant="h6">
                  {activityNames.get(selected.activityId) ?? 'Sesión'}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {formatSessionTime(selected.startAt, selected.timezone)} · Coach:{' '}
                  {coachNames.get(selected.coachId ?? '') ?? 'sin asignar'} · {selected.bookedCount}
                  /{selected.capacity} reservados · {selected.availableSpots} disponibles
                </Typography>
                <SessionRoster sessionId={selected.id} onFeedback={setToast} />
              </Stack>
            ) : (
              <Alert severity="info">Selecciona una sesión para ver sus inscriptos.</Alert>
            )}
          </Box>
        </Stack>
      </Box>

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Stack>
  );
}
