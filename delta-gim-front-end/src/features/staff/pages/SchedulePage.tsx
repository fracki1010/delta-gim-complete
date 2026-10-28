import { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { Toast, type ToastMessage } from '../../../components/ui/Toast';
import { ApiError } from '../../../lib/api-client';
import { useActivities } from '../../activities/hooks';
import { hasAnyRole } from '../../auth/roles';
import { useAuth } from '../../auth/hooks';
import {
  buildWeekDays,
  formatDayChip,
  groupSessionsByDay,
  resolveAgendaTimeZone,
  toDateKey,
} from '../../booking/lib/dates';
import {
  useAgenda,
  useCancelSession,
  useCreateSession,
  useGenerateSessions,
  useUpdateSession,
} from '../../sessions/hooks';
import type { Session } from '../../sessions/types';
import { useUsers } from '../../users/hooks';
import { ForbiddenState } from '../components/ForbiddenState';
import { FormDialog } from '../components/FormDialog';
import { QueryStateBoundary } from '../components/QueryStateBoundary';
import { StatusChip } from '../components/StatusChip';
import {
  agendaRange,
  formatDayLabel,
  formatRange,
  formatSessionClock,
  formatSessionTime,
  sessionState,
  shiftAnchor,
  todayKey,
} from '../lib/agenda';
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

/** Short weekday labels arrive lowercase (`lun`); the agenda reads them as `Lun`. */
function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function seatsLabel(session: Session): string {
  const free = session.availableSpots;
  if (free <= 0) {
    return 'Sin cupos';
  }
  return free === 1 ? '1 lugar libre' : `${free} lugares libres`;
}

interface SessionAgendaCardProps {
  readonly session: Session;
  readonly activityName: string;
  readonly coachName: string | null;
  readonly canManage: boolean;
  /** The next scheduled occurrence gets the single orange accent of the week. */
  readonly highlighted: boolean;
  readonly onEdit: (session: Session) => void;
  readonly onCancel: (session: Session) => void;
}

/**
 * One occurrence in the week agenda. The clock is the hero, the activity and
 * coach are the identity, and seats stay scannable on a phone.
 */
function SessionAgendaCard({
  session,
  activityName,
  coachName,
  canManage,
  highlighted,
  onEdit,
  onCancel,
}: SessionAgendaCardProps) {
  const theme = useTheme();
  const { color } = theme.tokens;
  const cancelled = sessionState(session) === 'cancelled';
  const clock = formatSessionClock(session.startAt, session.timezone);
  const accent = highlighted && !cancelled;
  const coach = coachName ?? session.coach?.name ?? 'Sin asignar';

  return (
    <Card
      component="article"
      aria-label={`${activityName} a las ${clock}`}
      data-testid={`session-card-${session.id}`}
      sx={{
        position: 'relative',
        bgcolor: color.surfaceContainerLow,
        borderStyle: cancelled ? 'dashed' : 'solid',
        borderColor: accent ? alpha(color.primaryContainer, 0.7) : color.outlineVariant,
        boxShadow: accent ? `inset 3px 0 0 ${color.primaryContainer}` : 'none',
        opacity: cancelled ? 0.74 : 1,
        transition: 'border-color 150ms ease',
        '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
        '&:hover': {
          borderColor: accent
            ? alpha(color.primaryContainer, 0.9)
            : alpha(color.primaryContainer, 0.45),
        },
      }}
    >
      <CardContent
        sx={{
          display: 'flex',
          flexDirection: 'column',
          gap: 1,
          p: { xs: 1.5, sm: 2 },
          '&:last-child': { pb: { xs: 1.5, sm: 2 } },
        }}
      >
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'flex-start', minWidth: 0 }}>
          <Box sx={{ minWidth: 60, flexShrink: 0 }}>
            <Typography
              variant="h5"
              component="p"
              sx={{
                fontFamily: theme.tokens.font.headline,
                fontWeight: 700,
                lineHeight: 1,
                letterSpacing: '-0.02em',
                textDecoration: cancelled ? 'line-through' : 'none',
              }}
            >
              {clock}
            </Typography>
          </Box>

          <Box sx={{ minWidth: 0, flexGrow: 1 }}>
            <Stack
              direction="row"
              spacing={1}
              sx={{ alignItems: 'center', justifyContent: 'space-between', minWidth: 0 }}
            >
              <Typography
                variant="subtitle1"
                component="h3"
                noWrap
                sx={{
                  fontWeight: 700,
                  minWidth: 0,
                  textDecoration: cancelled ? 'line-through' : 'none',
                }}
              >
                {activityName}
              </Typography>
              {cancelled ? <StatusChip label="Cancelada" tone="error" /> : null}
            </Stack>
            <Stack
              direction="row"
              spacing={0.5}
              sx={{ alignItems: 'center', color: 'text.secondary', minWidth: 0, mt: 0.25 }}
            >
              <MaterialSymbol name="person" size={14} />
              <Typography variant="caption" noWrap>
                {coach}
              </Typography>
            </Stack>
          </Box>
        </Stack>

        <Stack
          direction="row"
          spacing={0.75}
          sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5, color: 'text.secondary' }}
        >
          <MaterialSymbol name="groups" size={16} />
          <Typography variant="caption">
            {session.bookedCount}/{session.capacity} reservados
          </Typography>
          <Typography variant="caption" aria-hidden>
            ·
          </Typography>
          <Typography
            variant="caption"
            sx={{
              fontWeight: 600,
              color: session.availableSpots > 0 ? 'text.secondary' : 'error.main',
            }}
          >
            {seatsLabel(session)}
          </Typography>
        </Stack>

        {canManage ? (
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1}
            sx={{ pt: 0.5, alignItems: { xs: 'stretch', sm: 'center' } }}
          >
            <Button
              size="small"
              variant="outlined"
              onClick={() => onEdit(session)}
              aria-label={`Editar ${activityName} de las ${clock}`}
              sx={{ minHeight: 44 }}
            >
              Editar
            </Button>
            <Button
              size="small"
              color="error"
              variant="text"
              disabled={cancelled}
              onClick={() => onCancel(session)}
              aria-label={`Cancelar ${activityName} de las ${clock}`}
              sx={{ minHeight: 44 }}
            >
              Cancelar
            </Button>
          </Stack>
        ) : null}
      </CardContent>
    </Card>
  );
}

interface AgendaDayProps {
  readonly dayKey: string;
  readonly sessions: readonly Session[];
  readonly isToday: boolean;
  readonly activityNames: ReadonlyMap<string, string>;
  readonly coachNames: ReadonlyMap<string, string>;
  readonly canManage: boolean;
  readonly nextUpcomingId: string | null;
  readonly onEdit: (session: Session) => void;
  readonly onCancel: (session: Session) => void;
}

/** One Monday-to-Sunday day: a compact header and its occurrence cards. */
function AgendaDay({
  dayKey,
  sessions,
  isToday,
  activityNames,
  coachNames,
  canManage,
  nextUpcomingId,
  onEdit,
  onCancel,
}: AgendaDayProps) {
  const { weekday, day } = formatDayChip(dayKey);
  const count = sessions.length;

  return (
    <Box component="section" aria-label={`Sesiones del ${formatDayLabel(dayKey)}`}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1, minWidth: 0 }}>
        <Typography
          variant="subtitle1"
          component="h2"
          sx={{ fontWeight: 700, color: isToday ? 'primary.main' : 'text.primary', flexShrink: 0 }}
        >
          {capitalize(weekday)} {day}
        </Typography>
        {isToday ? (
          <Chip
            label="Hoy"
            size="small"
            variant="outlined"
            sx={{
              height: 20,
              fontSize: 11,
              fontWeight: 700,
              color: 'primary.main',
              borderColor: 'primary.main',
            }}
          />
        ) : null}
        <Box aria-hidden sx={{ flexGrow: 1, height: '1px', bgcolor: 'divider' }} />
        {count > 0 ? (
          <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
            {count === 1 ? '1 sesión' : `${count} sesiones`}
          </Typography>
        ) : null}
      </Stack>

      {count === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ pl: 0.5, fontStyle: 'italic' }}>
          Sin sesiones
        </Typography>
      ) : (
        <Stack spacing={1.25}>
          {sessions.map((session) => (
            <SessionAgendaCard
              key={session.id}
              session={session}
              activityName={activityNames.get(session.activityId) ?? 'Actividad sin nombre'}
              coachName={coachNames.get(session.coachId ?? '') ?? null}
              canManage={canManage}
              highlighted={session.id === nextUpcomingId}
              onEdit={onEdit}
              onCancel={onCancel}
            />
          ))}
        </Stack>
      )}
    </Box>
  );
}

/** Admin weekly schedule: navigate weeks, manage occurrences and recurrences. */
export function SchedulePage() {
  const theme = useTheme();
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

  const sessions = useMemo(() => sessionsQuery.data ?? [], [sessionsQuery.data]);
  const days = useMemo(() => buildWeekDays(from), [from]);
  // The week is grouped in the agenda's own zone so a late class never jumps days.
  const timeZone = useMemo(() => resolveAgendaTimeZone(sessions), [sessions]);
  const grouped = useMemo(() => groupSessionsByDay(sessions, timeZone), [sessions, timeZone]);
  const today = useMemo(() => toDateKey(new Date().toISOString(), timeZone), [timeZone]);

  const nextUpcomingId = useMemo(() => {
    const now = Date.now();
    const upcoming = sessions
      .filter((session) => session.status === 'scheduled' && Date.parse(session.startAt) >= now)
      .sort((left, right) => Date.parse(left.startAt) - Date.parse(right.startAt));
    return upcoming[0]?.id ?? null;
  }, [sessions]);

  const activityNames = useMemo(
    () => new Map((activitiesQuery.data ?? []).map((activity) => [activity.id, activity.name])),
    [activitiesQuery.data],
  );
  const coachNames = useMemo(
    () => new Map((coachesQuery.data ?? []).map((coach) => [coach.id, coach.name || coach.email])),
    [coachesQuery.data],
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
          <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
            <Button
              onClick={openRecurrence}
              startIcon={<MaterialSymbol name="event_repeat" size={18} />}
              sx={{ minHeight: 44 }}
            >
              Generar semana
            </Button>
            <Button
              variant="contained"
              onClick={openCreate}
              startIcon={<MaterialSymbol name="add" size={18} />}
              sx={{ minHeight: 44 }}
            >
              Nueva sesión
            </Button>
          </Stack>
        ) : null}
      </Box>

      <Card
        sx={{
          bgcolor: alpha(theme.tokens.color.surfaceContainerLow, 0.6),
          borderColor: 'divider',
        }}
      >
        <CardContent
          sx={{
            display: 'flex',
            flexDirection: { xs: 'column', sm: 'row' },
            gap: 1.5,
            alignItems: { xs: 'stretch', sm: 'center' },
            p: { xs: 1.5, sm: 2 },
            '&:last-child': { pb: { xs: 1.5, sm: 2 } },
          }}
        >
          <Stack
            direction="row"
            spacing={1}
            sx={{ alignItems: 'center', justifyContent: 'space-between', flexGrow: 1, minWidth: 0 }}
          >
            <Button
              onClick={() => setAnchor((current) => shiftAnchor('week', current, -1))}
              aria-label="Semana anterior"
              startIcon={<MaterialSymbol name="chevron_left" size={18} />}
              sx={{ minHeight: 44, flexShrink: 0 }}
            >
              Anterior
            </Button>
            <Typography
              variant="subtitle2"
              sx={{ textAlign: 'center', fontWeight: 700, minWidth: 0 }}
            >
              {formatRange('week', from, to)}
            </Typography>
            <Button
              onClick={() => setAnchor((current) => shiftAnchor('week', current, 1))}
              aria-label="Semana siguiente"
              endIcon={<MaterialSymbol name="chevron_right" size={18} />}
              sx={{ minHeight: 44, flexShrink: 0 }}
            >
              Siguiente
            </Button>
          </Stack>
          <FormControlLabel
            control={
              <Switch
                checked={includeCancelled}
                onChange={(event) => setIncludeCancelled(event.target.checked)}
              />
            }
            label="Mostrar canceladas"
            sx={{ m: 0, alignSelf: { xs: 'flex-start', sm: 'center' }, flexShrink: 0 }}
          />
        </CardContent>
      </Card>

      <QueryStateBoundary
        isLoading={sessionsQuery.isLoading}
        error={sessionsQuery.error}
        isEmpty={sessions.length === 0}
        emptyMessage="No hay sesiones esta semana."
        onRetry={() => void sessionsQuery.refetch()}
      >
        <Stack spacing={2.5}>
          {days.map((dayKey) => (
            <AgendaDay
              key={dayKey}
              dayKey={dayKey}
              sessions={grouped[dayKey] ?? []}
              isToday={dayKey === today}
              activityNames={activityNames}
              coachNames={coachNames}
              canManage={canManage}
              nextUpcomingId={nextUpcomingId}
              onEdit={openEdit}
              onCancel={(session) => {
                setCancelReason('');
                setCancelError(null);
                setCancelTarget(session);
              }}
            />
          ))}
        </Stack>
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
