import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormControlLabel from '@mui/material/FormControlLabel';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { Toast, type ToastMessage } from '../../../components/ui/Toast';
import { ApiError } from '../../../lib/api-client';
import { useActivities } from '../../activities/hooks';
import { useAuth } from '../../auth/hooks';
import { useAgenda } from '../../sessions/hooks';
import type { Session } from '../../sessions/types';
import { DataTable, type DataTableColumn } from '../components/DataTable';
import { ForbiddenState } from '../components/ForbiddenState';
import { QueryStateBoundary } from '../components/QueryStateBoundary';
import { SessionRoster } from '../components/SessionRoster';
import { StatusChip } from '../components/StatusChip';
import {
  agendaRange,
  formatRange,
  formatSessionTime,
  shiftAnchor,
  todayKey,
  type AgendaMode,
} from '../lib/agenda';

function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}

/** Coach agenda: own sessions, day/week navigation, roster and attendance. */
export function MySessionsPage() {
  const { user } = useAuth();
  const [mode, setMode] = useState<AgendaMode>('week');
  const [anchor, setAnchor] = useState(todayKey);
  const [includeCancelled, setIncludeCancelled] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const { from, to } = agendaRange(mode, anchor);
  const coachId = user?.id ?? null;
  const sessionsQuery = useAgenda(from, to, {
    coachId,
    includeCancelled,
    enabled: coachId !== null,
  });
  const activitiesQuery = useActivities(true);
  const activityNames = new Map(
    (activitiesQuery.data ?? []).map((activity) => [activity.id, activity.name]),
  );

  const sessions = sessionsQuery.data ?? [];
  const selected = sessions.find((session) => session.id === selectedId) ?? null;

  if (isForbidden(sessionsQuery.error)) {
    return <ForbiddenState onRetry={() => void sessionsQuery.refetch()} />;
  }

  const columns: readonly DataTableColumn<Session>[] = [
    {
      id: 'activity',
      header: 'Actividad',
      render: (session) => (
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {activityNames.get(session.activityId) ?? 'Actividad sin nombre'}
          </Typography>
          {session.status === 'cancelled' ? <StatusChip label="Cancelada" tone="error" /> : null}
        </Stack>
      ),
    },
    {
      id: 'when',
      header: 'Cuándo',
      render: (session) => formatSessionTime(session.startAt, session.timezone),
    },
    {
      id: 'seats',
      header: 'Lugares',
      align: 'right',
      render: (session) =>
        `${session.bookedCount}/${session.capacity} reservados · ${session.availableSpots} disponibles`,
    },
    {
      id: 'actions',
      header: '',
      align: 'right',
      render: (session) => (
        <Button size="small" onClick={() => setSelectedId(session.id)}>
          Inscriptos
        </Button>
      ),
    },
  ];

  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="h4" component="h1">
          Mis sesiones
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Tu agenda como coach, inscriptos y asistencia.
        </Typography>
      </Box>

      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <Button onClick={() => setAnchor((current) => shiftAnchor(mode, current, -1))}>
          Anterior
        </Button>
        <Typography variant="subtitle2">{formatRange(mode, from, to)}</Typography>
        <Button onClick={() => setAnchor((current) => shiftAnchor(mode, current, 1))}>
          Siguiente
        </Button>
        <ToggleButtonGroup
          size="small"
          exclusive
          value={mode}
          aria-label="Rango de la agenda"
          onChange={(_event, next: AgendaMode | null) => {
            if (next) {
              setMode(next);
            }
          }}
        >
          <ToggleButton value="day">Día</ToggleButton>
          <ToggleButton value="week">Semana</ToggleButton>
        </ToggleButtonGroup>
        <FormControlLabel
          control={
            <Switch
              checked={includeCancelled}
              onChange={(event) => setIncludeCancelled(event.target.checked)}
            />
          }
          label="Mostrar canceladas"
        />
      </Stack>

      <QueryStateBoundary
        isLoading={sessionsQuery.isLoading}
        error={sessionsQuery.error}
        onRetry={() => void sessionsQuery.refetch()}
      >
        <DataTable
          label="Mis sesiones"
          columns={columns}
          rows={sessions}
          getRowKey={(session) => session.id}
          emptyMessage="No hay sesiones asignadas en este rango."
        />
      </QueryStateBoundary>

      {selected ? (
        <Box>
          <Typography variant="h6">{activityNames.get(selected.activityId) ?? 'Sesión'}</Typography>
          <Typography variant="body2" color="text.secondary">
            {formatSessionTime(selected.startAt, selected.timezone)} · {selected.bookedCount}/
            {selected.capacity} reservados
          </Typography>
          <SessionRoster sessionId={selected.id} onFeedback={setToast} />
        </Box>
      ) : (
        <Alert severity="info">Selecciona una sesión para ver sus inscriptos.</Alert>
      )}

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Stack>
  );
}
