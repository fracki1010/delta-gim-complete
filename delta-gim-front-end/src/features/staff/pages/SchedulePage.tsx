import { useEffect, useMemo, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { alpha, keyframes, useTheme } from '@mui/material/styles';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { Toast, type ToastMessage } from '../../../components/ui/Toast';
import { ApiError } from '../../../lib/api-client';
import { ACTIVITY_CATEGORY_LABELS } from '../../activities/appearance';
import { useActivities } from '../../activities/hooks';
import type { Activity, ActivityCategory } from '../../activities/types';
import { ACTIVITY_CATEGORIES } from '../../activities/validation';
import { hasAnyRole } from '../../auth/roles';
import { useAuth } from '../../auth/hooks';
import { useSettings } from '../../settings/hooks';
import {
  addDaysToKey,
  buildWeekDays,
  formatDayChip,
  groupSessionsByDay,
  resolveAgendaTimeZone,
  startOfWeek,
  toDateKey,
} from '../../booking/lib/dates';
import {
  useAgenda,
  useCancelSession,
  useCreateSession,
  useDeactivateSessionRule,
  useDeleteSessionRule,
  useGenerateSessions,
  useSessionRules,
  useSuspendSessions,
  useUpdateSession,
  useUpdateSessionRule,
} from '../../sessions/hooks';
import type { SessionRuleUpdateInput } from '../../sessions/api';
import type { Session, SessionRule } from '../../sessions/types';
import { useUsers } from '../../users/hooks';
import { BookOnBehalfDialog } from '../components/BookOnBehalfDialog';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ForbiddenState } from '../components/ForbiddenState';
import { FormDialog } from '../components/FormDialog';
import { QueryStateBoundary } from '../components/QueryStateBoundary';
import { RuleEditDialog } from '../components/RuleEditDialog';
import { ScheduleFilters, type ActivityFilter } from '../components/ScheduleFilters';
import { SessionRoster } from '../components/SessionRoster';
import { StatusChip, type StatusTone } from '../components/StatusChip';
import {
  agendaRange,
  formatDayLabel,
  formatDayShort,
  formatSessionClock,
  formatSessionTime,
  formatWeekMonths,
  formatWeekRange,
  isoWeekNumber,
  sessionState,
  shiftAnchor,
  todayKey,
  type SessionState,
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

const WEEKDAYS = [
  { value: 1, label: 'Lun' },
  { value: 2, label: 'Mar' },
  { value: 3, label: 'Mié' },
  { value: 4, label: 'Jue' },
  { value: 5, label: 'Vie' },
  { value: 6, label: 'Sáb' },
  { value: 7, label: 'Dom' },
] as const;

/** Short Spanish weekday labels for a rule's weekly grid, for example `Lun · Mié`. */
function weekdaysLabel(weekdays: readonly number[]): string {
  return weekdays
    .map((value) => WEEKDAYS.find((day) => day.value === value)?.label)
    .filter((label) => label !== undefined)
    .join(' · ');
}

/** Session lifecycle as a staff member reads it in the week agenda. */
const STATE_META: Record<SessionState, { readonly label: string; readonly tone: StatusTone }> = {
  live: { label: 'En curso', tone: 'success' },
  upcoming: { label: 'Confirmada', tone: 'info' },
  finished: { label: 'Finalizada', tone: 'default' },
  cancelled: { label: 'Cancelada', tone: 'error' },
};

/** Soft breathing ring for the live indicator; color stays on the token layer. */
const pulse = keyframes`
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.35;
  }
`;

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

function percentOf(booked: number, capacity: number): number {
  return capacity > 0 ? Math.round((booked / capacity) * 100) : 0;
}

/** Small pulsing dot that signals a live system beside the page title. */
function LiveDot() {
  const theme = useTheme();

  return (
    <Box
      component="span"
      aria-hidden
      sx={{
        width: 8,
        height: 8,
        borderRadius: '50%',
        flexShrink: 0,
        bgcolor: theme.tokens.color.tertiaryContainer,
        boxShadow: `0 0 0 4px ${alpha(theme.tokens.color.tertiaryContainer, 0.16)}`,
        animation: `${pulse} 2.4s ease-in-out infinite`,
        '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
      }}
    />
  );
}

interface KpiCardProps {
  readonly label: string;
  readonly value: string;
  readonly hint: string;
}

/** A compact week metric: label, hero number, and what it counts. */
function KpiCard({ label, value, hint }: KpiCardProps) {
  return (
    <Card role="group" aria-label={label} sx={{ height: '100%' }}>
      <CardContent
        sx={{
          p: { xs: 1.25, sm: 2 },
          '&:last-child': { pb: { xs: 1.25, sm: 2 } },
        }}
      >
        <Typography
          variant="overline"
          color="text.secondary"
          sx={{
            display: 'block',
            lineHeight: 1.3,
            letterSpacing: '0.05em',
            // 12px is the smallest legible caption on a phone.
            fontSize: 12,
          }}
        >
          {label}
        </Typography>
        <Typography variant="h4" component="p" sx={{ fontWeight: 700, lineHeight: 1.15 }}>
          {value}
        </Typography>
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ display: { xs: 'none', sm: 'block' } }}
        >
          {hint}
        </Typography>
      </CardContent>
    </Card>
  );
}

interface SessionAgendaCardProps {
  readonly session: Session;
  readonly activity: Activity | undefined;
  readonly coachName: string | null;
  readonly canManage: boolean;
  /** The next scheduled occurrence gets the single orange accent of the week. */
  readonly highlighted: boolean;
  readonly onOpenRoster: (session: Session) => void;
  readonly onEdit: (session: Session) => void;
  readonly onCancel: (session: Session) => void;
}

/**
 * One occurrence in the week agenda. The clock is the hero, the activity chip
 * carries its category color, and seats stay scannable on a phone.
 */
function SessionAgendaCard({
  session,
  activity,
  coachName,
  canManage,
  highlighted,
  onOpenRoster,
  onEdit,
  onCancel,
}: SessionAgendaCardProps) {
  const theme = useTheme();
  const { color } = theme.tokens;
  const state = sessionState(session);
  const meta = STATE_META[state];
  const cancelled = state === 'cancelled';
  const clock = formatSessionClock(session.startAt, session.timezone);
  const accent = highlighted && !cancelled;
  const coach = coachName ?? session.coach?.name ?? 'Sin asignar';
  const activityName = activity?.name ?? 'Actividad sin nombre';
  const category = activity?.category ?? 'other';
  const categoryColor = activity?.color ?? color.primaryContainer;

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
        <Stack
          direction="row"
          spacing={1}
          sx={{ alignItems: 'center', justifyContent: 'space-between', minWidth: 0 }}
        >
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
          <StatusChip label={meta.label} tone={meta.tone} />
        </Stack>

        <Stack
          direction="row"
          spacing={1}
          sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5 }}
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
          <Chip
            size="small"
            label={ACTIVITY_CATEGORY_LABELS[category]}
            sx={{
              height: 24,
              fontSize: 12,
              fontWeight: 700,
              color: categoryColor,
              bgcolor: alpha(categoryColor, 0.14),
              border: `1px solid ${alpha(categoryColor, 0.35)}`,
            }}
          />
        </Stack>

        <Stack
          direction="row"
          spacing={0.5}
          sx={{ alignItems: 'center', color: 'text.secondary', minWidth: 0 }}
        >
          <MaterialSymbol name="person" size={14} />
          <Typography variant="caption" noWrap>
            {coach}
          </Typography>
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

        <LinearProgress
          variant="determinate"
          value={percentOf(session.bookedCount, session.capacity)}
          aria-label={`Ocupación de ${activityName}`}
          sx={{
            height: 6,
            borderRadius: 999,
            bgcolor: color.surfaceContainerHigh,
            '& .MuiLinearProgress-bar': {
              borderRadius: 999,
              backgroundColor: cancelled ? color.surfaceContainerHighest : color.primaryContainer,
            },
          }}
        />

        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1}
          sx={{ pt: 0.5, alignItems: { xs: 'stretch', sm: 'center' } }}
        >
          <Button
            size="small"
            variant="outlined"
            onClick={() => onOpenRoster(session)}
            startIcon={<MaterialSymbol name="groups" size={16} />}
            aria-label={`Ver inscriptos (${session.bookedCount}) de ${activityName} a las ${clock}`}
            sx={{ minHeight: 44 }}
          >
            Ver inscriptos ({session.bookedCount})
          </Button>
          {canManage ? (
            <>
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
            </>
          ) : null}
        </Stack>
      </CardContent>
    </Card>
  );
}

interface AgendaDayProps {
  readonly dayKey: string;
  readonly sessions: readonly Session[];
  readonly isToday: boolean;
  readonly activities: ReadonlyMap<string, Activity>;
  readonly coachNames: ReadonlyMap<string, string>;
  readonly canManage: boolean;
  readonly nextUpcomingId: string | null;
  readonly onOpenRoster: (session: Session) => void;
  readonly onEdit: (session: Session) => void;
  readonly onCancel: (session: Session) => void;
}

/** One Monday-to-Sunday day: a compact header and its occurrence cards. */
function AgendaDay({
  dayKey,
  sessions,
  isToday,
  activities,
  coachNames,
  canManage,
  nextUpcomingId,
  onOpenRoster,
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
              height: 24,
              fontSize: 12,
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
        <Box
          sx={{
            display: 'grid',
            gap: 1.25,
            gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' },
            alignItems: 'start',
          }}
        >
          {sessions.map((session) => (
            <SessionAgendaCard
              key={session.id}
              session={session}
              activity={activities.get(session.activityId)}
              coachName={coachNames.get(session.coachId ?? '') ?? null}
              canManage={canManage}
              highlighted={session.id === nextUpcomingId}
              onOpenRoster={onOpenRoster}
              onEdit={onEdit}
              onCancel={onCancel}
            />
          ))}
        </Box>
      )}
    </Box>
  );
}

/**
 * Admin weekly schedule: navigate weeks, inspect occupancy, open the roster and
 * manage occurrences. The day selector defaults to the whole week so no class
 * is hidden when the page opens; picking a day narrows the list to that day.
 */
export function SchedulePage() {
  const theme = useTheme();
  const { roles, user } = useAuth();
  const canManage = hasAnyRole(roles, ['admin']);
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
  const [suspendFrom, setSuspendFrom] = useState('');
  const [suspendTo, setSuspendTo] = useState('');
  const [suspendScope, setSuspendScope] = useState<'activity' | 'all'>('activity');
  const [suspendReason, setSuspendReason] = useState('');
  const [suspendError, setSuspendError] = useState<string | null>(null);
  const [ruleTarget, setRuleTarget] = useState<SessionRule | null>(null);
  const [ruleError, setRuleError] = useState<string | null>(null);
  const [deleteRuleTarget, setDeleteRuleTarget] = useState<SessionRule | null>(null);
  const [deleteRuleError, setDeleteRuleError] = useState<string | null>(null);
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
  const suspendRangeInvalid = Boolean(suspendFrom && suspendTo && suspendTo < suspendFrom);
  const suspendPreviewQuery = useAgenda(suspendFrom, suspendTo, {
    activityId: suspendScope === 'activity' ? (suspendTarget?.activityId ?? null) : null,
    enabled: suspendTarget !== null && suspendRangeValid,
  });
  const activitiesQuery = useActivities(true);
  const coachesQuery = useUsers({ roles: ['coach'], limit: 50 });
  const createMutation = useCreateSession();
  const updateMutation = useUpdateSession();
  const cancelMutation = useCancelSession();
  const generateMutation = useGenerateSessions();
  const suspendMutation = useSuspendSessions();
  const rulesQuery = useSessionRules({ enabled: canManage });
  const deactivateRuleMutation = useDeactivateSessionRule();
  const deleteRuleMutation = useDeleteSessionRule();
  const updateRuleMutation = useUpdateSessionRule();
  const [ruleEditTarget, setRuleEditTarget] = useState<SessionRule | null>(null);
  const [ruleEditError, setRuleEditError] = useState<string | null>(null);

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
    if (!suspendTarget) return;

    const sessionDay = toDateKey(suspendTarget.startAt, suspendTarget.timezone);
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

  const closeSuspend = () => {
    setSuspendTarget(null);
    setSuspendError(null);
  };

  const submitSuspend = async () => {
    if (!suspendTarget || !suspendRangeValid) return;

    setSuspendError(null);
    try {
      const result = await suspendMutation.mutateAsync({
        activityId: suspendScope === 'activity' ? suspendTarget.activityId : undefined,
        from: suspendFrom,
        to: suspendTo,
        reason: suspendReason,
      });
      setSuspendTarget(null);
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

  const closeDeactivateRule = () => {
    setRuleTarget(null);
    setRuleError(null);
  };

  /** Stopping a rule keeps the sessions already materialized; it only stops future ones. */
  const submitDeactivateRule = async () => {
    if (!ruleTarget) return;

    setRuleError(null);
    try {
      await deactivateRuleMutation.mutateAsync(ruleTarget.id);
      setRuleTarget(null);
      setToast({ message: 'Recurrencia detenida.', severity: 'success' });
    } catch (error) {
      setRuleError(messageOf(error, 'No se pudo detener la recurrencia.'));
    }
  };

  const closeRuleEdit = () => {
    setRuleEditTarget(null);
    setRuleEditError(null);
  };

  /** Template edits apply to future occurrences; a time change cancels booked ones. */
  const submitRuleEdit = async (input: SessionRuleUpdateInput) => {
    if (!ruleEditTarget) return;

    setRuleEditError(null);
    try {
      await updateRuleMutation.mutateAsync({ id: ruleEditTarget.id, input });
      closeRuleEdit();
      setToast({ message: 'Recurrencia actualizada.', severity: 'success' });
    } catch (error) {
      setRuleEditError(messageOf(error, 'No se pudo actualizar la recurrencia.'));
    }
  };

  const closeDeleteRule = () => {
    setDeleteRuleTarget(null);
    setDeleteRuleError(null);
  };

  /** Deleting a rule also cancels its future occurrences with the usual cascade. */
  const submitDeleteRule = async () => {
    if (!deleteRuleTarget) return;

    setDeleteRuleError(null);
    try {
      const result = await deleteRuleMutation.mutateAsync(deleteRuleTarget.id);
      setDeleteRuleTarget(null);
      setToast({
        message:
          result.deleted > 0
            ? `Recurrencia eliminada. ${result.deleted} ${
                result.deleted === 1 ? 'clase cancelada' : 'clases canceladas'
              }.`
            : 'Recurrencia eliminada.',
        severity: 'success',
      });
    } catch (error) {
      setDeleteRuleError(messageOf(error, 'No se pudo eliminar la recurrencia.'));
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
        <Card aria-label="Recurrencias activas" sx={{ borderColor: 'divider' }}>
          <CardContent
            sx={{
              p: { xs: 1.5, sm: 2 },
              '&:last-child': { pb: { xs: 1.5, sm: 2 } },
            }}
          >
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1.5 }}>
              <MaterialSymbol name="autorenew" size={20} />
              <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700 }}>
                Recurrencias activas
              </Typography>
            </Stack>
            {rulesQuery.isLoading ? (
              <LinearProgress aria-label="Cargando recurrencias" />
            ) : rulesQuery.isError ? (
              <Alert severity="error">No se pudieron cargar las recurrencias.</Alert>
            ) : (rulesQuery.data ?? []).length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                No hay recurrencias activas.
              </Typography>
            ) : (
              <Stack component="ul" spacing={1} sx={{ listStyle: 'none', m: 0, p: 0 }}>
                {(rulesQuery.data ?? []).map((rule) => {
                  const activityName =
                    activities.get(rule.activityId)?.name ?? 'Actividad sin nombre';

                  return (
                    <Box
                      component="li"
                      key={rule.id}
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1,
                        flexWrap: 'wrap',
                        py: 1,
                        borderTop: '1px solid',
                        borderColor: 'divider',
                        '&:first-of-type': { borderTop: 0, pt: 0 },
                      }}
                    >
                      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                        <Typography variant="subtitle2" noWrap sx={{ fontWeight: 700 }}>
                          {activityName}
                        </Typography>
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{ display: 'block' }}
                        >
                          {weekdaysLabel(rule.weekdays)} · {rule.startTime} h · desde{' '}
                          {formatDayShort(rule.startsOn)}
                        </Typography>
                      </Box>
                      <Button
                        size="small"
                        variant="outlined"
                        color="error"
                        onClick={() => {
                          setRuleError(null);
                          setRuleTarget(rule);
                        }}
                        startIcon={<MaterialSymbol name="stop_circle" size={16} />}
                        sx={{ minHeight: 44, flexShrink: 0 }}
                      >
                        Detener
                      </Button>
                      <Button
                        size="small"
                        variant="outlined"
                        onClick={() => {
                          setRuleEditError(null);
                          setRuleEditTarget(rule);
                        }}
                        startIcon={<MaterialSymbol name="edit" size={16} />}
                        sx={{ minHeight: 44, flexShrink: 0 }}
                      >
                        Editar
                      </Button>
                      <Button
                        size="small"
                        variant="contained"
                        color="error"
                        onClick={() => {
                          setDeleteRuleError(null);
                          setDeleteRuleTarget(rule);
                        }}
                        startIcon={<MaterialSymbol name="delete" size={16} />}
                        sx={{ minHeight: 44, flexShrink: 0 }}
                      >
                        Eliminar
                      </Button>
                    </Box>
                  );
                })}
              </Stack>
            )}
          </CardContent>
        </Card>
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
        open={suspendTarget !== null}
        title="Suspender clase"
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

      <ConfirmDialog
        open={ruleTarget !== null}
        title="¿Detener recurrencia?"
        description={
          ruleTarget
            ? `La recurrencia de ${
                activities.get(ruleTarget.activityId)?.name ?? 'esta actividad'
              } dejará de generar clases nuevas. Las clases ya generadas se mantienen.`
            : ''
        }
        confirmLabel="Detener"
        isSubmitting={deactivateRuleMutation.isPending}
        error={ruleError}
        onConfirm={() => void submitDeactivateRule()}
        onClose={closeDeactivateRule}
      />

      <ConfirmDialog
        open={deleteRuleTarget !== null}
        title="¿Eliminar recurrencia?"
        description={
          deleteRuleTarget
            ? `Se cancelarán las clases futuras de la recurrencia de ${
                activities.get(deleteRuleTarget.activityId)?.name ?? 'esta actividad'
              } y dejará de generarse. Las clases pasadas se mantienen.`
            : ''
        }
        confirmLabel="Eliminar"
        isSubmitting={deleteRuleMutation.isPending}
        error={deleteRuleError}
        onConfirm={() => void submitDeleteRule()}
        onClose={closeDeleteRule}
      />

      <RuleEditDialog
        key={ruleEditTarget?.id ?? 'no-rule'}
        open={ruleEditTarget !== null}
        rule={ruleEditTarget}
        activityName={
          ruleEditTarget
            ? (activities.get(ruleEditTarget.activityId)?.name ?? 'Actividad')
            : ''
        }
        coaches={(coachesQuery.data ?? []).map((coach) => ({
          id: coach.id,
          label: coach.name || coach.email,
        }))}
        isSubmitting={updateRuleMutation.isPending}
        error={ruleEditError}
        onClose={closeRuleEdit}
        onSubmit={(input) => void submitRuleEdit(input)}
      />

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Stack>
  );
}
