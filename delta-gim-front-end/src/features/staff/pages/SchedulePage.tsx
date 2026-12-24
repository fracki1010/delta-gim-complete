import { useEffect, useMemo, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { Toast, type ToastMessage } from '../../../components/ui/Toast';
import { useActivities } from '../../activities/hooks';
import type { ActivityCategory } from '../../activities/types';
import { ACTIVITY_CATEGORIES } from '../../activities/validation';
import { hasAnyRole } from '../../auth/roles';
import { useAuth } from '../../auth/hooks';
import { useNavigate } from 'react-router';
import { useSettings } from '../../settings/hooks';
import {
  addDaysToKey,
  buildWeekDays,
  groupSessionsByDay,
  resolveAgendaTimeZone,
  startOfWeek,
  toDateKey,
} from '../../booking/lib/dates';
import {
  useAgenda,
  useCancelSession,
  useCreateSession,
  useGenerateSessions,
  useSuspendSessions,
  useUpdateSession,
} from '../../sessions/hooks';
import type { Session } from '../../sessions/types';
import { useUsers } from '../../users/hooks';
import { BookOnBehalfDialog } from '../components/BookOnBehalfDialog';
import { ForbiddenState } from '../components/ForbiddenState';
import { FormDialog } from '../components/FormDialog';
import { QueryStateBoundary } from '../components/QueryStateBoundary';
import { ScheduleFilters, type ActivityFilter } from '../components/ScheduleFilters';
import { SessionRoster } from '../components/SessionRoster';
import {
  agendaRange,
  formatSessionTime,
  formatWeekMonths,
  formatWeekRange,
  isoWeekNumber,
  shiftAnchor,
  todayKey,
} from '../lib/agenda';
import {
  applyActivityDefaults,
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
import {
  AgendaDay,
  KpiCard,
  LiveDot,
  WEEKDAYS,
  isForbidden,
  messageOf,
  percentOf,
} from '../components/SchedulePresentation';

export function SchedulePage() {
  const theme = useTheme();
  const { roles, user } = useAuth();
  const canManage = hasAnyRole(roles, ['admin']);
  const navigate = useNavigate();
  // Only reception and admin may book a member into a session on their behalf;
  // coaches keep the self-service flow and the roster's attendance actions.
  const canAddMember = hasAnyRole(roles, ['reception', 'admin']);
  // Admins see the tenant-wide week; a coach lands on the same page but only
  // for their own sessions, matching the "Coach lands on their schedule" rule.
  const coachId = canManage ? null : (user?.id ?? null);

  const [anchor, setAnchor] = useState(todayKey);
  const [includeCancelled, setIncludeCancelled] = useState(false);
  const [selectedDay, setSelectedDay] = useState<string>('week');
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('all');
  const [rosterSession, setRosterSession] = useState<Session | null>(null);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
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
  const [suspendTarget, setSuspendTarget] = useState<Session | null>(null);
  // Day closure: the same dialog without a session, always for the whole gym.
  const [suspendAllOpen, setSuspendAllOpen] = useState(false);
  const [suspendFrom, setSuspendFrom] = useState('');
  const [suspendTo, setSuspendTo] = useState('');
  const [suspendScope, setSuspendScope] = useState<'activity' | 'all'>('activity');
  const [suspendReason, setSuspendReason] = useState('');
  const [suspendError, setSuspendError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const settingsQuery = useSettings();
  const { from, to } = agendaRange('week', anchor);
  const sessionsQuery = useAgenda(from, to, {
    coachId,
    includeCancelled,
    enabled: canManage || coachId !== null,
  });
  // The suspension dialog previews the affected occurrences for one activity.
  // An empty or inverted range keeps the query idle until both dates are valid.
  const suspendRangeValid = Boolean(suspendFrom && suspendTo && suspendFrom <= suspendTo);
  const suspendOpen = suspendTarget !== null || suspendAllOpen;
  const suspendRangeInvalid = Boolean(suspendFrom && suspendTo && suspendTo < suspendFrom);
  const suspendPreviewQuery = useAgenda(suspendFrom, suspendTo, {
    activityId: suspendScope === 'activity' ? (suspendTarget?.activityId ?? null) : null,
    enabled: suspendOpen && suspendRangeValid,
  });
  const activitiesQuery = useActivities(true);
  const coachesQuery = useUsers({ roles: ['coach'], limit: 50 });
  const createMutation = useCreateSession();
  const updateMutation = useUpdateSession();
  const cancelMutation = useCancelSession();
  const generateMutation = useGenerateSessions();
  const suspendMutation = useSuspendSessions();

  const sessions = useMemo(() => sessionsQuery.data ?? [], [sessionsQuery.data]);
  const days = useMemo(() => buildWeekDays(from), [from]);
  // The week is grouped in the gym zone so a late class never jumps days.
  const timeZone = useMemo(
    () => resolveAgendaTimeZone(sessions, settingsQuery.data?.timezone),
    [sessions, settingsQuery.data?.timezone],
  );
  const today = useMemo(() => toDateKey(new Date().toISOString(), timeZone), [timeZone]);
  // Re-anchor once when the gym zone arrives so the default week follows the
  // gym clock; later navigation stays fully manual.
  const anchoredToGymZone = useRef(false);
  useEffect(() => {
    if (anchoredToGymZone.current || !settingsQuery.data) {
      return;
    }
    anchoredToGymZone.current = true;
    if (!days.includes(today)) {
      setAnchor(today);
    }
  }, [settingsQuery.data, days, today]);
  const activities = useMemo(
    () => new Map((activitiesQuery.data ?? []).map((activity) => [activity.id, activity])),
    [activitiesQuery.data],
  );
  const coachNames = useMemo(
    () => new Map((coachesQuery.data ?? []).map((coach) => [coach.id, coach.name || coach.email])),
    [coachesQuery.data],
  );
  // Only active templates may seed new sessions; the full catalog still feeds
  // the agenda so sessions of deactivated activities keep their name/color.
  const activeActivities = useMemo(
    () => (activitiesQuery.data ?? []).filter((activity) => activity.isActive),
    [activitiesQuery.data],
  );
  const activeActivitiesById = useMemo(
    () => new Map(activeActivities.map((activity) => [activity.id, activity])),
    [activeActivities],
  );
  const firstActiveActivityId = activeActivities[0]?.id ?? '';
  const resolveActiveActivityId = (candidate: string): string =>
    candidate && activeActivitiesById.has(candidate) ? candidate : firstActiveActivityId;
  /** Replace a deactivated selection with the first active template. */
  const ensureActiveActivity = <
    T extends { activityId: string; capacity: string; durationMinutes: string },
  >(
    values: T,
  ): T => {
    if (!values.activityId || activeActivitiesById.has(values.activityId)) return values;
    const fallback = activeActivitiesById.get(firstActiveActivityId);
    return fallback
      ? applyActivityDefaults({ ...values, activityId: fallback.id }, fallback)
      : values;
  };

  const filteredSessions = useMemo(() => {
    if (activityFilter === 'all') {
      return sessions;
    }
    return sessions.filter(
      (session) => (activities.get(session.activityId)?.category ?? 'other') === activityFilter,
    );
  }, [sessions, activityFilter, activities]);

  const grouped = useMemo(
    () => groupSessionsByDay(filteredSessions, timeZone),
    [filteredSessions, timeZone],
  );

  const activeDay = useMemo(() => {
    if (selectedDay === 'week' || !days.includes(selectedDay)) {
      return 'week';
    }
    return selectedDay;
  }, [selectedDay, days]);
  const visibleDays = activeDay === 'week' ? days : [activeDay];

  const dayCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const dayKey of days) {
      counts[dayKey] = grouped[dayKey]?.length ?? 0;
    }
    return counts;
  }, [days, grouped]);

  // Category counts come from the whole week so the chip row shows the
  // distribution before a filter narrows the agenda.
  const activityCounts = useMemo(() => {
    const counts = Object.fromEntries(
      ACTIVITY_CATEGORIES.map((category) => [category, 0]),
    ) as Record<ActivityCategory, number>;
    for (const session of sessions) {
      const category = activities.get(session.activityId)?.category ?? 'other';
      counts[category] += 1;
    }
    return counts;
  }, [sessions, activities]);

  const scheduled = useMemo(
    () => sessions.filter((session) => session.status === 'scheduled'),
    [sessions],
  );
  const totalCapacity = scheduled.reduce((sum, session) => sum + session.capacity, 0);
  const totalBooked = scheduled.reduce((sum, session) => sum + session.bookedCount, 0);
  const occupancy = percentOf(totalBooked, totalCapacity);

  const nextUpcomingId = useMemo(() => {
    const now = Date.now();
    const upcoming = sessions
      .filter((session) => session.status === 'scheduled' && Date.parse(session.startAt) >= now)
      .sort((left, right) => Date.parse(left.startAt) - Date.parse(right.startAt));
    return upcoming[0]?.id ?? null;
  }, [sessions]);

  const suspendPreviewCount = useMemo(
    () =>
      (suspendPreviewQuery.data ?? []).filter((session) => session.status === 'scheduled').length,
    [suspendPreviewQuery.data],
  );

  // A catalog refresh may deactivate the activity already chosen in an open
  // dialog; fall back to the first active template instead of keeping a stale
  // pick that can no longer be submitted. Edit keeps its own session activity.
  useEffect(() => {
    if (!activitiesQuery.data || !formOpen || editing !== null) return;
    setForm(ensureActiveActivity);
  }, [activitiesQuery.data, formOpen, editing]);

  useEffect(() => {
    if (!activitiesQuery.data || !recurrenceOpen) return;
    setRecurrence(ensureActiveActivity);
  }, [activitiesQuery.data, recurrenceOpen]);

  if (isForbidden(sessionsQuery.error)) {
    return <ForbiddenState onRetry={() => void sessionsQuery.refetch()} />;
  }

  const shiftWeek = (delta: number) => {
    setAnchor((current) => shiftAnchor('week', current, delta));
    // A day chosen in the previous week is not part of the new one.
    setSelectedDay('week');
  };

  /** Apply the activity defaults when the dialog opens already seeded. */
  const withPreselectedActivity = <
    T extends { activityId: string; capacity: string; durationMinutes: string },
  >(
    values: T,
  ): T => applyActivityDefaults(values, activeActivitiesById.get(values.activityId));

  const openCreate = (preselectedActivityId = '') => {
    setEditing(null);
    const activityId = resolveActiveActivityId(preselectedActivityId);
    setForm(withPreselectedActivity({ ...emptySessionForm(from), activityId }));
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

  const openRecurrence = (preselectedActivityId = '') => {
    const activityId = resolveActiveActivityId(preselectedActivityId);
    setRecurrence(withPreselectedActivity({ ...emptyRecurrenceForm(from, to), activityId }));
    setRecurrenceErrors({});
    setRecurrenceError(null);
    setRecurrenceOpen(true);
  };

  /** Selecting an activity always refreshes both inherited fields. */
  const changeFormActivity = (activityId: string) => {
    setForm((current) =>
      applyActivityDefaults({ ...current, activityId }, activeActivitiesById.get(activityId)),
    );
  };

  const changeRecurrenceActivity = (activityId: string) => {
    setRecurrence((current) =>
      applyActivityDefaults({ ...current, activityId }, activeActivitiesById.get(activityId)),
    );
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

  /** Prefill both bounds with the roster's own date: one confirm suspends just it. */
  const openSuspend = (session: Session) => {
    const date = toDateKey(session.startAt, session.timezone);
    setSuspendFrom(date);
    setSuspendTo(date);
    setSuspendScope('activity');
    setSuspendReason('');
    setSuspendError(null);
    setSuspendTarget(session);
  };

  /**
   * Quick ranges follow the gym calendar of the session being suspended: the
   * local day, its Monday-to-Sunday week, or the week after.
   */
  const applySuspendPreset = (preset: 'day' | 'week' | 'next-week') => {
    const sessionDay = suspendTarget
      ? toDateKey(suspendTarget.startAt, suspendTarget.timezone)
      : suspendFrom;
    if (preset === 'day') {
      setSuspendFrom(sessionDay);
      setSuspendTo(sessionDay);
      return;
    }

    const weekStart = startOfWeek(sessionDay);
    const start = preset === 'week' ? weekStart : addDaysToKey(weekStart, 7);
    setSuspendFrom(start);
    setSuspendTo(addDaysToKey(start, 6));
  };

  const openCloseDay = (dayKey: string) => {
    setSuspendFrom(dayKey);
    setSuspendTo(dayKey);
    setSuspendScope('all');
    setSuspendReason('');
    setSuspendError(null);
    setSuspendAllOpen(true);
  };

  const closeSuspend = () => {
    setSuspendTarget(null);
    setSuspendAllOpen(false);
    setSuspendError(null);
  };

  const submitSuspend = async () => {
    if (!suspendOpen || !suspendRangeValid) return;

    setSuspendError(null);
    try {
      const result = await suspendMutation.mutateAsync({
        activityId:
          suspendScope === 'activity' && suspendTarget ? suspendTarget.activityId : undefined,
        from: suspendFrom,
        to: suspendTo,
        reason: suspendReason,
      });
      setSuspendTarget(null);
      setSuspendAllOpen(false);
      setRosterSession(null);
      setToast({
        message:
          result.suspended > 0
            ? `${result.suspended} clases suspendidas.`
            : 'No había clases en ese rango.',
        severity: result.suspended > 0 ? 'success' : 'info',
      });
    } catch (error) {
      setSuspendError(messageOf(error, 'No se pudieron suspender las clases.'));
    }
  };

  return (
    <Stack spacing={2}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
        <Box sx={{ flexGrow: 1, minWidth: 220 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Typography variant="h4" component="h1">
              Horario
            </Typography>
            <LiveDot />
          </Stack>
          <Typography variant="body2" color="text.secondary">
            Planifica la semana, ajusta la capacidad y genera clases recurrentes.
          </Typography>
        </Box>
        {canManage ? (
          <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
            <Button
              onClick={() => openRecurrence()}
              startIcon={<MaterialSymbol name="event_repeat" size={18} />}
              sx={{ minHeight: 44 }}
            >
              Generar semana
            </Button>
            <Button
              variant="contained"
              onClick={() => openCreate()}
              startIcon={<MaterialSymbol name="add" size={18} />}
              sx={{ minHeight: 44 }}
            >
              Nueva sesión
            </Button>
          </Stack>
        ) : null}
      </Box>

      <Box
        sx={{
          display: 'grid',
          gap: { xs: 1, sm: 2 },
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
        }}
      >
        <KpiCard
          label="Sesiones"
          value={String(scheduled.length)}
          hint="programadas en la semana"
        />
        <KpiCard label="Cupos totales" value={String(totalCapacity)} hint="suma de capacidades" />
        <KpiCard
          label="Ocupación"
          value={`${occupancy}%`}
          hint={`${totalBooked} de ${totalCapacity} reservados`}
        />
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
            spacing={0.5}
            sx={{ alignItems: 'center', flexGrow: 1, minWidth: 0 }}
          >
            <IconButton
              onClick={() => shiftWeek(-1)}
              aria-label="Semana anterior"
              sx={{ flexShrink: 0 }}
            >
              <MaterialSymbol name="chevron_left" size={20} />
            </IconButton>
            <Box sx={{ minWidth: 0, flexGrow: 1, textAlign: 'center' }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 700, lineHeight: 1.3 }}>
                {formatWeekRange(from, to)}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Semana {isoWeekNumber(from)} · {formatWeekMonths(from, to)}
              </Typography>
            </Box>
            <IconButton
              onClick={() => shiftWeek(1)}
              aria-label="Semana siguiente"
              sx={{ flexShrink: 0 }}
            >
              <MaterialSymbol name="chevron_right" size={20} />
            </IconButton>
          </Stack>
          <FormControlLabel
            control={
              <Switch
                checked={includeCancelled}
                onChange={(event) => setIncludeCancelled(event.target.checked)}
              />
            }
            label="Ver canceladas"
            sx={{ m: 0, alignSelf: { xs: 'flex-start', sm: 'center' }, flexShrink: 0 }}
          />
        </CardContent>
      </Card>

      <ScheduleFilters
        days={days}
        activeDay={activeDay}
        dayCounts={dayCounts}
        totalCount={filteredSessions.length}
        activityFilter={activityFilter}
        activityCounts={activityCounts}
        onSelectDay={setSelectedDay}
        onSelectActivity={setActivityFilter}
      />

      <QueryStateBoundary
        isLoading={sessionsQuery.isLoading}
        error={sessionsQuery.error}
        isEmpty={sessions.length === 0}
        emptyMessage="No hay sesiones esta semana."
        onRetry={() => void sessionsQuery.refetch()}
      >
        {filteredSessions.length === 0 ? (
          <Alert severity="info">No hay sesiones para este filtro.</Alert>
        ) : (
          <Stack spacing={2.5}>
            {visibleDays.map((dayKey) => (
              <AgendaDay
                key={dayKey}
                dayKey={dayKey}
                sessions={grouped[dayKey] ?? []}
                isToday={dayKey === today}
                activities={activities}
                coachNames={coachNames}
                canManage={canManage}
                nextUpcomingId={nextUpcomingId}
                onOpenRoster={setRosterSession}
                onEdit={openEdit}
                onCloseDay={openCloseDay}
                onCancel={(session) => {
                  setCancelReason('');
                  setCancelError(null);
                  setCancelTarget(session);
                }}
              />
            ))}
          </Stack>
        )}
      </QueryStateBoundary>

      {canManage ? (
        <Card
          aria-label="Plantilla recurrente"
          sx={{
            background: `linear-gradient(140deg, ${alpha(
              theme.tokens.color.primaryContainer,
              0.12,
            )}, ${theme.tokens.color.surfaceContainerLow} 72%)`,
            borderColor: alpha(theme.tokens.color.primaryContainer, 0.45),
          }}
        >
          <CardContent
            sx={{
              display: 'flex',
              flexDirection: { xs: 'column', sm: 'row' },
              gap: 1.5,
              alignItems: { xs: 'stretch', sm: 'center' },
              justifyContent: 'space-between',
              p: { xs: 1.5, sm: 2 },
              '&:last-child': { pb: { xs: 1.5, sm: 2 } },
            }}
          >
            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
              <Box
                aria-hidden
                sx={{
                  width: 40,
                  height: 40,
                  borderRadius: '50%',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                  color: theme.tokens.color.primaryContainer,
                  bgcolor: alpha(theme.tokens.color.primaryContainer, 0.14),
                }}
              >
                <MaterialSymbol name="event_repeat" size={22} />
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                  Plantilla recurrente
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Replicá el horario de una actividad en toda la semana.
                </Typography>
              </Box>
            </Stack>
            <Button
              variant="outlined"
              onClick={() => openRecurrence()}
              startIcon={<MaterialSymbol name="event_repeat" size={18} />}
              sx={{ minHeight: 44, flexShrink: 0 }}
            >
              Replicar horario
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {canManage ? (
        <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button
            variant="outlined"
            startIcon={<MaterialSymbol name="autorenew" size={18} />}
            onClick={() => navigate('/staff/schedule/recurrences')}
            sx={{ minHeight: 44 }}
          >
            Recurrencias activas
          </Button>
          <Button
            variant="outlined"
            startIcon={<MaterialSymbol name="restore" size={18} />}
            onClick={() => navigate('/staff/schedule/cancelled')}
            sx={{ minHeight: 44 }}
          >
            Clases canceladas
          </Button>
        </Box>
      ) : null}

      <BottomSheet
        open={rosterSession !== null}
        title={`Inscriptos — ${rosterSession ? (activities.get(rosterSession.activityId)?.name ?? 'Sesión') : ''}`}
        onClose={() => {
          setRosterSession(null);
          setAddMemberOpen(false);
        }}
        footer={
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1, flexWrap: 'wrap' }}>
            {canManage ? (
              <Button
                color="error"
                variant="outlined"
                onClick={() => {
                  if (rosterSession) openSuspend(rosterSession);
                }}
                startIcon={<MaterialSymbol name="event_busy" size={18} />}
                sx={{ minHeight: 44 }}
              >
                Suspender clase
              </Button>
            ) : null}
            <Button onClick={() => setRosterSession(null)} sx={{ minHeight: 44 }}>
              Cerrar
            </Button>
          </Box>
        }
      >
        {rosterSession ? (
          <>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              {formatSessionTime(rosterSession.startAt, rosterSession.timezone)}
            </Typography>
            <SessionRoster
              sessionId={rosterSession.id}
              startAt={rosterSession.startAt}
              endAt={rosterSession.endAt}
              onFeedback={setToast}
              availableSpots={rosterSession.availableSpots}
              onAddMember={canAddMember ? () => setAddMemberOpen(true) : undefined}
            />
          </>
        ) : null}
      </BottomSheet>

      {rosterSession && canAddMember ? (
        <BookOnBehalfDialog
          open={addMemberOpen}
          sessionId={rosterSession.id}
          onClose={() => setAddMemberOpen(false)}
          onFeedback={setToast}
        />
      ) : null}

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
              onChange={(event) => changeFormActivity(event.target.value)}
              error={Boolean(formErrors.activityId)}
              helperText={formErrors.activityId}
              fullWidth
            >
              {activeActivities.map((activity) => (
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
                helperText={formErrors.durationMinutes ?? 'Sugerida desde la actividad; editable'}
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
              helperText={formErrors.capacity ?? 'Sugerida desde la actividad; editable'}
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
            onChange={(event) => changeRecurrenceActivity(event.target.value)}
            error={Boolean(recurrenceErrors.activityId)}
            helperText={recurrenceErrors.activityId}
            fullWidth
          >
            {activeActivities.map((activity) => (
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
              sx={{ flexWrap: 'wrap', maxWidth: '100%' }}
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
          <Box>
            <FormControlLabel
              control={
                <Switch
                  checked={recurrence.endless}
                  onChange={(event) =>
                    setRecurrence((current) => ({ ...current, endless: event.target.checked }))
                  }
                />
              }
              label="Infinito"
              sx={{ m: 0, alignSelf: 'flex-start' }}
            />
            {recurrence.endless ? (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                Se generan por mes automáticamente, no hace falta vigencia.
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
            {recurrence.endless ? null : (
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
            )}
            <TextField
              label="Duración (minutos)"
              type="number"
              value={recurrence.durationMinutes}
              onChange={(event) =>
                setRecurrence((current) => ({ ...current, durationMinutes: event.target.value }))
              }
              error={Boolean(recurrenceErrors.durationMinutes)}
              helperText={
                recurrenceErrors.durationMinutes ?? 'Sugerida desde la actividad; editable'
              }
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
              helperText={recurrenceErrors.capacity ?? 'Sugerida desde la actividad; editable'}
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
              ? `${
                  activities.get(cancelTarget.activityId)?.name ?? 'Esta sesión'
                } del ${formatSessionTime(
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

      <FormDialog
        open={suspendOpen}
        title={suspendTarget ? 'Suspender clase' : 'Cerrar día'}
        submitLabel="Suspender clases"
        isSubmitting={suspendMutation.isPending}
        submitDisabled={
          !suspendRangeValid || suspendPreviewQuery.isLoading || suspendPreviewCount === 0
        }
        error={suspendError}
        onClose={closeSuspend}
        onSubmit={() => void submitSuspend()}
      >
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField
            label="Actividad"
            value={
              suspendScope === 'all'
                ? 'Todas las actividades'
                : suspendTarget
                  ? (activities.get(suspendTarget.activityId)?.name ?? 'Actividad sin nombre')
                  : ''
            }
            slotProps={{ input: { readOnly: true } }}
            fullWidth
          />
          <Box>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ display: 'block', mb: 0.75 }}
            >
              Rango rápido
            </Typography>
            <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
              <Button
                size="small"
                variant="outlined"
                onClick={() => applySuspendPreset('day')}
                sx={{ minHeight: 44 }}
              >
                Solo este día
              </Button>
              <Button
                size="small"
                variant="outlined"
                onClick={() => applySuspendPreset('week')}
                sx={{ minHeight: 44 }}
              >
                Esta semana
              </Button>
              <Button
                size="small"
                variant="outlined"
                onClick={() => applySuspendPreset('next-week')}
                sx={{ minHeight: 44 }}
              >
                Próxima semana
              </Button>
            </Stack>
          </Box>
          {suspendTarget ? (
            <Box>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: 'block', mb: 0.75 }}
              >
                Aplica a
              </Typography>
              <ToggleButtonGroup
                exclusive
                value={suspendScope}
                aria-label="Aplica a"
                onChange={(_event, next: 'activity' | 'all' | null) => {
                  if (next) setSuspendScope(next);
                }}
                sx={{ flexWrap: 'wrap' }}
              >
                <ToggleButton value="activity" sx={{ minHeight: 44 }}>
                  Solo esta actividad
                </ToggleButton>
                <ToggleButton value="all" sx={{ minHeight: 44 }}>
                  Todas las actividades
                </ToggleButton>
              </ToggleButtonGroup>
            </Box>
          ) : null}
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
            <TextField
              label="Desde"
              type="date"
              value={suspendFrom}
              onChange={(event) => setSuspendFrom(event.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
              fullWidth
            />
            <TextField
              label="Hasta"
              type="date"
              value={suspendTo}
              onChange={(event) => setSuspendTo(event.target.value)}
              error={suspendRangeInvalid}
              helperText={
                suspendRangeInvalid
                  ? 'La fecha final debe ser igual o posterior a la inicial.'
                  : undefined
              }
              slotProps={{ inputLabel: { shrink: true } }}
              fullWidth
            />
          </Box>
          <TextField
            label="Motivo (opcional)"
            value={suspendReason}
            onChange={(event) => setSuspendReason(event.target.value)}
            multiline
            minRows={2}
            fullWidth
          />
          <Alert severity="warning">
            Se cancelarán las reservas y se devolverán los créditos de las clases suspendidas.
          </Alert>
          {suspendRangeValid ? (
            <Typography variant="subtitle1" role="status" sx={{ fontWeight: 700 }}>
              {suspendPreviewQuery.isLoading
                ? 'Contando clases…'
                : suspendPreviewCount > 0
                  ? suspendPreviewCount === 1
                    ? 'Se suspenderá 1 clase'
                    : `Se suspenderán ${suspendPreviewCount} clases`
                  : 'No hay clases en ese rango.'}
            </Typography>
          ) : null}
        </Stack>
      </FormDialog>

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Stack>
  );
}
