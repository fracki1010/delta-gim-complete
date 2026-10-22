import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormControlLabel from '@mui/material/FormControlLabel';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { Toast, type ToastMessage } from '../../../components/ui/Toast';
import { ApiError } from '../../../lib/api-client';
import { useActivities } from '../../activities/hooks';
import { hasAnyRole } from '../../auth/roles';
import { useAuth } from '../../auth/hooks';
import {
  useAgenda,
  useCancelSession,
  useCreateSession,
  useGenerateSessions,
  useUpdateSession,
} from '../../sessions/hooks';
import type { Session } from '../../sessions/types';
import { useUsers } from '../../users/hooks';
import { DataTable, type DataTableColumn } from '../components/DataTable';
import { ForbiddenState } from '../components/ForbiddenState';
import { FormDialog } from '../components/FormDialog';
import { QueryStateBoundary } from '../components/QueryStateBoundary';
import { StatusChip } from '../components/StatusChip';
import { agendaRange, formatRange, formatSessionTime, shiftAnchor, todayKey } from '../lib/agenda';
import {
  emptyRecurrenceForm,
  emptySessionForm,
  toGenerationInput,
  toSessionFormValues,
  toSessionInput,
  toSessionUpdateInput,
  validateRecurrenceForm,
  validateSessionForm,
  type RecurrenceFormErrors,
  type RecurrenceFormValues,
  type SessionFormErrors,
  type SessionFormValues,
} from '../lib/session-form';

const WEEKDAYS = [
  { value: 1, label: 'Lun' },
  { value: 2, label: 'Mar' },
  { value: 3, label: 'Mié' },
  { value: 4, label: 'Jue' },
  { value: 5, label: 'Vie' },
  { value: 6, label: 'Sáb' },
  { value: 7, label: 'Dom' },
] as const;

function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** Admin weekly schedule: navigate weeks, manage occurrences and recurrences. */
export function SchedulePage() {
  const { roles, user } = useAuth();
  const canManage = hasAnyRole(roles, ['admin']);
  // Admins see the tenant-wide week; a coach lands on the same page but only
  // for their own sessions, matching the "Coach lands on their schedule" rule.
  const coachId = canManage ? null : (user?.id ?? null);

  const [anchor, setAnchor] = useState(todayKey);
  const [includeCancelled, setIncludeCancelled] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Session | null>(null);
  const [form, setForm] = useState<SessionFormValues>(emptySessionForm(todayKey()));
  const [formErrors, setFormErrors] = useState<SessionFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [recurrenceOpen, setRecurrenceOpen] = useState(false);
  const [recurrence, setRecurrence] = useState<RecurrenceFormValues>(
    emptyRecurrenceForm(todayKey(), todayKey()),
  );
  const [recurrenceErrors, setRecurrenceErrors] = useState<RecurrenceFormErrors>({});
  const [recurrenceError, setRecurrenceError] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Session | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const { from, to } = agendaRange('week', anchor);
  const sessionsQuery = useAgenda(from, to, {
    coachId,
    includeCancelled,
    enabled: canManage || coachId !== null,
  });
  const activitiesQuery = useActivities(true);
  const coachesQuery = useUsers({ roles: ['coach'], limit: 50 });
  const createMutation = useCreateSession();
  const updateMutation = useUpdateSession();
  const cancelMutation = useCancelSession();
  const generateMutation = useGenerateSessions();

  const sessions = sessionsQuery.data ?? [];
  const activityNames = new Map(
    (activitiesQuery.data ?? []).map((activity) => [activity.id, activity.name]),
  );
  const coachNames = new Map(
    (coachesQuery.data ?? []).map((coach) => [coach.id, coach.name || coach.email]),
  );

  if (isForbidden(sessionsQuery.error)) {
    return <ForbiddenState onRetry={() => void sessionsQuery.refetch()} />;
  }

  const openCreate = () => {
    setEditing(null);
    setForm(emptySessionForm(from));
    setFormErrors({});
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (session: Session) => {
    setEditing(session);
    setForm(toSessionFormValues(session));
    setFormErrors({});
    setFormError(null);
    setFormOpen(true);
  };

  const openRecurrence = () => {
    setRecurrence(emptyRecurrenceForm(from, to));
    setRecurrenceErrors({});
    setRecurrenceError(null);
    setRecurrenceOpen(true);
  };

  const submitSession = async () => {
    const errors = validateSessionForm(form, { requireActivity: editing === null });
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setFormError(null);
    try {
      if (editing) {
        await updateMutation.mutateAsync({ id: editing.id, input: toSessionUpdateInput(form) });
      } else {
        await createMutation.mutateAsync(toSessionInput(form));
      }
      setFormOpen(false);
      setToast({
        message: editing ? 'Sesión actualizada.' : 'Sesión creada.',
        severity: 'success',
      });
    } catch (error) {
      // Capacity and conflict failures stay inside the dialog with the values intact.
      setFormError(messageOf(error, 'No se pudo guardar la sesión.'));
    }
  };

  const submitRecurrence = async () => {
    const errors = validateRecurrenceForm(recurrence);
    setRecurrenceErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setRecurrenceError(null);
    try {
      const result = await generateMutation.mutateAsync(toGenerationInput(recurrence));
      setRecurrenceOpen(false);
      setToast({
        message: `Se crearon ${result.created} y se omitieron ${result.skipped}.`,
        severity: result.created > 0 ? 'success' : 'info',
      });
    } catch (error) {
      setRecurrenceError(messageOf(error, 'No se pudo generar la programación.'));
    }
  };

  const submitCancel = async () => {
    if (!cancelTarget) return;

    setCancelError(null);
    try {
      await cancelMutation.mutateAsync({ id: cancelTarget.id, reason: cancelReason });
      setCancelTarget(null);
      setCancelReason('');
      setToast({ message: 'Sesión cancelada.', severity: 'success' });
    } catch (error) {
      setCancelError(messageOf(error, 'No se pudo cancelar la sesión.'));
    }
  };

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
      id: 'coach',
      header: 'Coach',
      render: (session) =>
        session.coachId ? (coachNames.get(session.coachId) ?? 'Coach') : 'Sin asignar',
    },
    {
      id: 'seats',
      header: 'Lugares',
      align: 'right',
      render: (session) =>
        `${session.bookedCount}/${session.capacity} reservados · ${session.availableSpots} disponibles`,
    },
    ...(canManage
      ? [
          {
            id: 'actions',
            header: 'Acciones',
            align: 'right' as const,
            render: (session: Session) => (
              <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
                <Button size="small" onClick={() => openEdit(session)}>
                  Editar
                </Button>
                <Button
                  size="small"
                  color="error"
                  disabled={session.status === 'cancelled'}
                  onClick={() => {
                    setCancelReason('');
                    setCancelError(null);
                    setCancelTarget(session);
                  }}
                >
                  Cancelar
                </Button>
              </Stack>
            ),
          },
        ]
      : []),
  ];

  return (
    <Stack spacing={2}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
        <Box sx={{ flexGrow: 1, minWidth: 220 }}>
          <Typography variant="h4" component="h1">
            Horario
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Planifica la semana, ajusta la capacidad y genera clases recurrentes.
          </Typography>
        </Box>
        {canManage ? (
          <Stack direction="row" spacing={1}>
            <Button onClick={openRecurrence}>Generar semana</Button>
            <Button variant="contained" onClick={openCreate}>
              Nueva sesión
            </Button>
          </Stack>
        ) : null}
      </Box>

      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <Button onClick={() => setAnchor((current) => shiftAnchor('week', current, -1))}>
          Anterior
        </Button>
        <Typography variant="subtitle2">{formatRange('week', from, to)}</Typography>
        <Button onClick={() => setAnchor((current) => shiftAnchor('week', current, 1))}>
          Siguiente
        </Button>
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
          label="Horario semanal"
          columns={columns}
          rows={sessions}
          getRowKey={(session) => session.id}
          emptyMessage="No hay sesiones esta semana."
        />
      </QueryStateBoundary>

      <FormDialog
        open={formOpen}
        title={editing ? 'Editar sesión' : 'Nueva sesión'}
        submitLabel={editing ? 'Guardar cambios' : 'Crear sesión'}
        isSubmitting={createMutation.isPending || updateMutation.isPending}
        error={formError}
        onClose={() => setFormOpen(false)}
        onSubmit={() => void submitSession()}
      >
        <Stack spacing={2} sx={{ pt: 1 }}>
          {editing ? null : (
            <TextField
              select
              label="Actividad"
              value={form.activityId}
              onChange={(event) =>
                setForm((current) => ({ ...current, activityId: event.target.value }))
              }
              error={Boolean(formErrors.activityId)}
              helperText={formErrors.activityId}
              fullWidth
            >
              {(activitiesQuery.data ?? [])
                .filter((activity) => activity.isActive)
                .map((activity) => (
                  <MenuItem key={activity.id} value={activity.id}>
                    {activity.name}
                  </MenuItem>
                ))}
            </TextField>
          )}
          <TextField
            select
            label="Coach"
            value={form.coachId}
            onChange={(event) =>
              setForm((current) => ({ ...current, coachId: event.target.value }))
            }
            fullWidth
          >
            <MenuItem value="">Sin asignar</MenuItem>
            {(coachesQuery.data ?? []).map((coach) => (
              <MenuItem key={coach.id} value={coach.id}>
                {coach.name || coach.email}
              </MenuItem>
            ))}
          </TextField>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
            <TextField
              label="Fecha"
              type="date"
              value={form.date}
              onChange={(event) => setForm((current) => ({ ...current, date: event.target.value }))}
              error={Boolean(formErrors.date)}
              helperText={formErrors.date}
              slotProps={{ inputLabel: { shrink: true } }}
              fullWidth
            />
            <TextField
              label="Hora de inicio"
              type="time"
              value={form.time}
              onChange={(event) => setForm((current) => ({ ...current, time: event.target.value }))}
              error={Boolean(formErrors.time)}
              helperText={formErrors.time}
              slotProps={{ inputLabel: { shrink: true } }}
              fullWidth
            />
            {editing ? null : (
              <TextField
                label="Duración (minutos)"
                type="number"
                value={form.durationMinutes}
                onChange={(event) =>
                  setForm((current) => ({ ...current, durationMinutes: event.target.value }))
                }
                error={Boolean(formErrors.durationMinutes)}
                helperText={
                  formErrors.durationMinutes ?? 'Se usa la duración de la actividad por defecto'
                }
                fullWidth
              />
            )}
            <TextField
              label="Capacidad"
              type="number"
              value={form.capacity}
              onChange={(event) =>
                setForm((current) => ({ ...current, capacity: event.target.value }))
              }
              error={Boolean(formErrors.capacity)}
              helperText={formErrors.capacity ?? 'Se usa la capacidad de la actividad por defecto'}
              fullWidth
            />
            <TextField
              label="Ubicación"
              value={form.location}
              onChange={(event) =>
                setForm((current) => ({ ...current, location: event.target.value }))
              }
              fullWidth
            />
            <TextField
              label="Zona"
              value={form.zone}
              onChange={(event) => setForm((current) => ({ ...current, zone: event.target.value }))}
              fullWidth
            />
          </Box>
        </Stack>
      </FormDialog>

      <FormDialog
        open={recurrenceOpen}
        title="Generar semana"
        submitLabel="Generar"
        isSubmitting={generateMutation.isPending}
        error={recurrenceError}
        onClose={() => setRecurrenceOpen(false)}
        onSubmit={() => void submitRecurrence()}
      >
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField
            select
            label="Actividad"
            value={recurrence.activityId}
            onChange={(event) =>
              setRecurrence((current) => ({ ...current, activityId: event.target.value }))
            }
            error={Boolean(recurrenceErrors.activityId)}
            helperText={recurrenceErrors.activityId}
            fullWidth
          >
            {(activitiesQuery.data ?? [])
              .filter((activity) => activity.isActive)
              .map((activity) => (
                <MenuItem key={activity.id} value={activity.id}>
                  {activity.name}
                </MenuItem>
              ))}
          </TextField>
          <TextField
            select
            label="Coach"
            value={recurrence.coachId}
            onChange={(event) =>
              setRecurrence((current) => ({ ...current, coachId: event.target.value }))
            }
            fullWidth
          >
            <MenuItem value="">Sin asignar</MenuItem>
            {(coachesQuery.data ?? []).map((coach) => (
              <MenuItem key={coach.id} value={coach.id}>
                {coach.name || coach.email}
              </MenuItem>
            ))}
          </TextField>
          <Box>
            <ToggleButtonGroup
              value={recurrence.weekdays}
              aria-label="Días de la semana"
              onChange={(_event, next: number[]) =>
                setRecurrence((current) => ({ ...current, weekdays: next }))
              }
            >
              {WEEKDAYS.map((day) => (
                <ToggleButton key={day.value} value={day.value}>
                  {day.label}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
            {recurrenceErrors.weekdays ? (
              <Typography variant="caption" color="error">
                {recurrenceErrors.weekdays}
              </Typography>
            ) : null}
          </Box>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
            <TextField
              label="Hora de inicio"
              type="time"
              value={recurrence.startTime}
              onChange={(event) =>
                setRecurrence((current) => ({ ...current, startTime: event.target.value }))
              }
              error={Boolean(recurrenceErrors.startTime)}
              helperText={recurrenceErrors.startTime}
              slotProps={{ inputLabel: { shrink: true } }}
              fullWidth
            />
            <TextField
              label="Zona horaria"
              value={recurrence.timezone}
              onChange={(event) =>
                setRecurrence((current) => ({ ...current, timezone: event.target.value }))
              }
              error={Boolean(recurrenceErrors.timezone)}
              helperText={recurrenceErrors.timezone}
              fullWidth
            />
            <TextField
              label="Desde"
              type="date"
              value={recurrence.from}
              onChange={(event) =>
                setRecurrence((current) => ({ ...current, from: event.target.value }))
              }
              error={Boolean(recurrenceErrors.from)}
              helperText={recurrenceErrors.from}
              slotProps={{ inputLabel: { shrink: true } }}
              fullWidth
            />
            <TextField
              label="Hasta"
              type="date"
              value={recurrence.to}
              onChange={(event) =>
                setRecurrence((current) => ({ ...current, to: event.target.value }))
              }
              error={Boolean(recurrenceErrors.to)}
              helperText={recurrenceErrors.to}
              slotProps={{ inputLabel: { shrink: true } }}
              fullWidth
            />
            <TextField
              label="Duración (minutos)"
              type="number"
              value={recurrence.durationMinutes}
              onChange={(event) =>
                setRecurrence((current) => ({ ...current, durationMinutes: event.target.value }))
              }
              error={Boolean(recurrenceErrors.durationMinutes)}
              helperText={recurrenceErrors.durationMinutes ?? 'Sobrescritura opcional'}
              fullWidth
            />
            <TextField
              label="Capacidad"
              type="number"
              value={recurrence.capacity}
              onChange={(event) =>
                setRecurrence((current) => ({ ...current, capacity: event.target.value }))
              }
              error={Boolean(recurrenceErrors.capacity)}
              helperText={recurrenceErrors.capacity ?? 'Sobrescritura opcional'}
              fullWidth
            />
          </Box>
          <TextField
            label="Fechas de excepción"
            value={recurrence.exceptions}
            onChange={(event) =>
              setRecurrence((current) => ({ ...current, exceptions: event.target.value }))
            }
            error={Boolean(recurrenceErrors.exceptions)}
            helperText={recurrenceErrors.exceptions ?? 'Fechas YYYY-MM-DD separadas por comas'}
            fullWidth
          />
          <Alert severity="info">
            Volver a ejecutar la misma regla es seguro: las ocurrencias existentes se informan como
            omitidas.
          </Alert>
        </Stack>
      </FormDialog>

      <FormDialog
        open={cancelTarget !== null}
        title="¿Cancelar sesión?"
        submitLabel="Cancelar sesión"
        isSubmitting={cancelMutation.isPending}
        error={cancelError}
        onClose={() => setCancelTarget(null)}
        onSubmit={() => void submitCancel()}
      >
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography variant="body2">
            {cancelTarget
              ? `${activityNames.get(cancelTarget.activityId) ?? 'Esta sesión'} del ${formatSessionTime(
                  cancelTarget.startAt,
                  cancelTarget.timezone,
                )} se marcará como cancelada.`
              : ''}
          </Typography>
          <TextField
            label="Motivo (opcional)"
            value={cancelReason}
            onChange={(event) => setCancelReason(event.target.value)}
            multiline
            minRows={2}
            fullWidth
          />
        </Stack>
      </FormDialog>

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Stack>
  );
}
