import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha, keyframes, useTheme } from '@mui/material/styles';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { ApiError } from '../../../lib/api-client';
import { ACTIVITY_CATEGORY_LABELS } from '../../activities/appearance';
import type { Activity } from '../../activities/types';
import { formatDayChip } from '../../booking/lib/dates';
import type { Session } from '../../sessions/types';
import { StatusChip, type StatusTone } from '../components/StatusChip';
import { formatDayLabel, formatSessionClock, sessionState, type SessionState } from '../lib/agenda';

export const WEEKDAYS = [
  { value: 1, label: 'Lun' },
  { value: 2, label: 'Mar' },
  { value: 3, label: 'Mié' },
  { value: 4, label: 'Jue' },
  { value: 5, label: 'Vie' },
  { value: 6, label: 'Sáb' },
  { value: 7, label: 'Dom' },
] as const;

/** Short Spanish weekday labels for a rule's weekly grid, for example `Lun · Mié`. */
export function weekdaysLabel(weekdays: readonly number[]): string {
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

export function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}

export function messageOf(error: unknown, fallback: string): string {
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

export function percentOf(booked: number, capacity: number): number {
  return capacity > 0 ? Math.round((booked / capacity) * 100) : 0;
}

/** Small pulsing dot that signals a live system beside the page title. */
export function LiveDot() {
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
export function KpiCard({ label, value, hint }: KpiCardProps) {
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
  readonly onCloseDay: (dayKey: string) => void;
}

/** One Monday-to-Sunday day: a compact header and its occurrence cards. */
export function AgendaDay({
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
  onCloseDay,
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
        {canManage && count > 0 ? (
          <Button
            size="small"
            color="error"
            variant="outlined"
            startIcon={<MaterialSymbol name="event_busy" size={16} />}
            onClick={() => onCloseDay(dayKey)}
            sx={{ minHeight: 44, flexShrink: 0 }}
          >
            Cerrar día
          </Button>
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
