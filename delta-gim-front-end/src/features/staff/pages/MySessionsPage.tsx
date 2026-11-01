import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { Toast, type ToastMessage } from '../../../components/ui/Toast';
import { ApiError } from '../../../lib/api-client';
import { useActivities } from '../../activities/hooks';
import { useAuth } from '../../auth/hooks';
import { useAgenda } from '../../sessions/hooks';
import type { Session } from '../../sessions/types';
import { ForbiddenState } from '../components/ForbiddenState';
import { QueryStateBoundary } from '../components/QueryStateBoundary';
import { SessionRoster } from '../components/SessionRoster';
import { StatusChip, type StatusTone } from '../components/StatusChip';
import {
  agendaRange,
  formatRange,
  formatSessionClock,
  formatSessionTime,
  sessionState,
  shiftAnchor,
  todayKey,
  type AgendaMode,
  type SessionState,
} from '../lib/agenda';

/** Session lifecycle as a coach reads it: the class is coming, running or gone. */
const STATE_META: Record<SessionState, { readonly label: string; readonly tone: StatusTone }> = {
  upcoming: { label: 'Confirmada', tone: 'info' },
  live: { label: 'En curso', tone: 'success' },
  finished: { label: 'Finalizada', tone: 'default' },
  cancelled: { label: 'Cancelada', tone: 'error' },
};

const DESKTOP_STICKY_TOP = 'calc(88px + env(safe-area-inset-top))';

function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}

function percentOf(booked: number, capacity: number): number {
  return capacity > 0 ? Math.round((booked / capacity) * 100) : 0;
}

function freeSeatsLabel(free: number): string {
  if (free <= 0) {
    return 'Sin cupos';
  }
  return free === 1 ? '1 cupo libre' : `${free} cupos libres`;
}

/** Weekday and date in the session's own zone, so the card reads across a week. */
function formatSessionDay(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    timeZone,
  }).format(new Date(iso));
}

function sessionActivityName(session: Session | null, names: ReadonlyMap<string, string>): string {
  if (!session) {
    return 'Sesión';
  }
  return names.get(session.activityId) ?? 'Actividad sin nombre';
}

function StateBadge({ state }: { readonly state: SessionState }) {
  const meta = STATE_META[state];

  return <StatusChip label={meta.label} tone={meta.tone} />;
}

interface KpiCardProps {
  readonly label: string;
  readonly value: string;
  readonly hint: string;
}

/** A compact range metric: label, hero number, and what it counts. */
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

interface SessionCardProps {
  readonly session: Session;
  readonly activityName: string;
  readonly selected: boolean;
  readonly interactive: boolean;
  readonly onSelect: () => void;
  readonly onOpenRoster: () => void;
}

/**
 * One class in the coach agenda: the clock is the hero, the activity and status
 * sit above the occupancy bar, and the roster action stays a 44px target.
 */
function SessionCard({
  session,
  activityName,
  selected,
  interactive,
  onSelect,
  onOpenRoster,
}: SessionCardProps) {
  const theme = useTheme();
  const { color } = theme.tokens;
  const state = sessionState(session);
  const cancelled = state === 'cancelled';
  const clock = formatSessionClock(session.startAt, session.timezone);
  const free = session.availableSpots;

  return (
    <Card
      component="article"
      aria-label={`${activityName} a las ${clock}`}
      onClick={interactive ? onSelect : undefined}
      sx={{
        position: 'relative',
        cursor: interactive ? 'pointer' : 'default',
        background: selected
          ? `linear-gradient(145deg, ${alpha(color.primaryContainer, 0.16)}, ${color.surfaceContainerLow} 72%)`
          : color.surfaceContainerLow,
        borderStyle: cancelled ? 'dashed' : 'solid',
        borderColor: selected ? alpha(color.primaryContainer, 0.8) : color.outlineVariant,
        boxShadow: selected ? `inset 0 0 0 1px ${alpha(color.primaryContainer, 0.35)}` : 'none',
        opacity: cancelled ? 0.74 : 1,
        transition: 'border-color 150ms ease, background 150ms ease',
        '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
        '&:hover': {
          borderColor: selected
            ? alpha(color.primaryContainer, 0.8)
            : alpha(color.primaryContainer, 0.45),
        },
      }}
    >
      <CardContent
        sx={{
          display: 'flex',
          flexDirection: 'column',
          gap: 1,
          p: { xs: 1.75, sm: 2 },
          '&:last-child': { pb: { xs: 1.75, sm: 2 } },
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
          <StateBadge state={state} />
        </Stack>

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

        <Typography variant="caption" color="text.secondary" noWrap component="p">
          {formatSessionDay(session.startAt, session.timezone)}
        </Typography>

        <Stack
          direction="row"
          sx={{ alignItems: 'baseline', justifyContent: 'space-between', mt: 0.25 }}
        >
          <Typography variant="caption" color="text.secondary">
            Reservas
          </Typography>
          <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
            {session.bookedCount}/{session.capacity}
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
          direction="row"
          spacing={1}
          sx={{
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            rowGap: 1,
          }}
        >
          <Typography
            variant="caption"
            sx={{ color: free > 0 ? 'text.secondary' : 'error.main', fontWeight: 600 }}
          >
            {freeSeatsLabel(free)}
          </Typography>
          <Button
            size="small"
            variant={selected ? 'contained' : 'outlined'}
            aria-pressed={selected}
            aria-label={`Ver inscriptos (${session.bookedCount}) de ${activityName} a las ${clock}`}
            onClick={(event) => {
              event.stopPropagation();
              onOpenRoster();
            }}
            startIcon={<MaterialSymbol name="groups" size={16} />}
            sx={{ minHeight: 44, flexShrink: 0 }}
          >
            Ver inscriptos ({session.bookedCount})
          </Button>
        </Stack>
      </CardContent>
    </Card>
  );
}

interface SelectedSessionHeaderProps {
  readonly session: Session;
  readonly activityName: string;
}

/** Sticky panel header: which class is open, when, and how full it is. */
function SelectedSessionHeader({ session, activityName }: SelectedSessionHeaderProps) {
  const theme = useTheme();
  const { color } = theme.tokens;
  const state = sessionState(session);
  const cancelled = state === 'cancelled';

  return (
    <Card
      sx={{
        background: `linear-gradient(145deg, ${alpha(
          color.primaryContainer,
          0.12,
        )}, ${color.surfaceContainerLow} 72%)`,
        borderColor: alpha(color.primaryContainer, 0.5),
      }}
    >
      <CardContent sx={{ p: { xs: 2, sm: 2.5 }, '&:last-child': { pb: { xs: 2, sm: 2.5 } } }}>
        <Stack
          direction="row"
          spacing={1}
          sx={{ alignItems: 'center', justifyContent: 'space-between', minWidth: 0 }}
        >
          <Typography
            variant="h4"
            component="p"
            sx={{
              fontFamily: theme.tokens.font.headline,
              fontWeight: 700,
              lineHeight: 1,
              letterSpacing: '-0.02em',
              textDecoration: cancelled ? 'line-through' : 'none',
            }}
          >
            {formatSessionClock(session.startAt, session.timezone)}
          </Typography>
          <StateBadge state={state} />
        </Stack>
        <Typography variant="h6" component="h2" sx={{ fontWeight: 700, mt: 0.5 }}>
          {activityName}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {formatSessionTime(session.startAt, session.timezone)}
        </Typography>

        <Stack
          direction="row"
          sx={{ alignItems: 'baseline', justifyContent: 'space-between', mt: 2 }}
        >
          <Typography variant="overline" color="text.secondary" sx={{ lineHeight: 1.2 }}>
            Ocupación
          </Typography>
          <Typography variant="h6" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
            {session.bookedCount}/{session.capacity}
          </Typography>
        </Stack>
        <LinearProgress
          variant="determinate"
          value={percentOf(session.bookedCount, session.capacity)}
          aria-label={`Ocupación de ${activityName}`}
          sx={{
            mt: 0.75,
            height: 6,
            borderRadius: 999,
            bgcolor: color.surfaceContainerHigh,
            '& .MuiLinearProgress-bar': {
              borderRadius: 999,
              backgroundColor: cancelled ? color.surfaceContainerHighest : color.primaryContainer,
            },
          }}
        />
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
          {freeSeatsLabel(session.availableSpots)}
        </Typography>
      </CardContent>
    </Card>
  );
}

interface SessionsRosterPanelProps {
  readonly session: Session;
  readonly activityName: string;
  readonly onFeedback: (toast: ToastMessage) => void;
}

/** Desktop workspace: the selected class header and its roster, side by side. */
function SessionsRosterPanel({ session, activityName, onFeedback }: SessionsRosterPanelProps) {
  return (
    <Box component="section" aria-label="Sesión seleccionada">
      <SelectedSessionHeader session={session} activityName={activityName} />
      <Box sx={{ mt: 2 }}>
        <SessionRoster
          sessionId={session.id}
          startAt={session.startAt}
          endAt={session.endAt}
          onFeedback={onFeedback}
          attendedLabel="Presente"
          availableSpots={session.availableSpots}
        />
      </Box>
    </Box>
  );
}

/** Coach agenda: own sessions, day/week navigation, roster and attendance. */
export function MySessionsPage() {
  const theme = useTheme();
  const { color } = theme.tokens;
  const isDesktop = useMediaQuery(theme.breakpoints.up('md'));
  const { user } = useAuth();
  const [mode, setMode] = useState<AgendaMode>('week');
  const [anchor, setAnchor] = useState(todayKey);
  const [includeCancelled, setIncludeCancelled] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sheetSessionId, setSheetSessionId] = useState<string | null>(null);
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

  const sessions = [...(sessionsQuery.data ?? [])].sort(
    (left, right) => Date.parse(left.startAt) - Date.parse(right.startAt),
  );

  // The panel opens on the next class the coach still has to teach; a day with
  // only past classes falls back to the most recent one.
  const selected =
    sessions.find((session) => session.id === selectedId) ??
    sessions.find(
      (session) => session.status === 'scheduled' && Date.parse(session.startAt) >= Date.now(),
    ) ??
    sessions[0] ??
    null;

  const sheetSession = sessions.find((session) => session.id === sheetSessionId) ?? null;

  const totalBooked = sessions.reduce((sum, session) => sum + session.bookedCount, 0);
  const totalFree = sessions.reduce((sum, session) => sum + session.availableSpots, 0);

  if (isForbidden(sessionsQuery.error)) {
    return <ForbiddenState onRetry={() => void sessionsQuery.refetch()} />;
  }

  const selectSession = (session: Session) => {
    setSelectedId(session.id);
  };

  const openRoster = (session: Session) => {
    setSelectedId(session.id);
    // Desktop already shows the roster in the sticky panel; the sheet is mobile-only.
    if (!isDesktop) {
      setSheetSessionId(session.id);
    }
  };

  const closeSheet = () => setSheetSessionId(null);

  const shift = (delta: number) => {
    setAnchor((current) => shiftAnchor(mode, current, delta));
    closeSheet();
  };

  const changeMode = (next: AgendaMode | null) => {
    if (!next) {
      return;
    }
    setMode(next);
    closeSheet();
  };

  return (
    <Stack spacing={2}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 2,
          flexWrap: 'wrap',
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h4" component="h1">
            Mis sesiones
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Tu agenda como coach, inscriptos y asistencia.
          </Typography>
        </Box>
        <Chip
          label={`${sessions.length} ${sessions.length === 1 ? 'sesión' : 'sesiones'}`}
          aria-label="Sesiones en el rango"
          sx={{
            alignSelf: { xs: 'flex-start', sm: 'center' },
            fontWeight: 700,
            color: color.primaryContainer,
            bgcolor: alpha(color.primaryContainer, 0.12),
            border: `1px solid ${alpha(color.primaryContainer, 0.35)}`,
          }}
        />
      </Box>

      <Card
        sx={{
          bgcolor: alpha(color.surfaceContainerLow, 0.6),
          borderColor: 'divider',
        }}
      >
        <CardContent
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 1.5,
            alignItems: 'center',
            p: { xs: 1.5, sm: 2 },
            '&:last-child': { pb: { xs: 1.5, sm: 2 } },
          }}
        >
          <Stack
            direction="row"
            spacing={0.5}
            sx={{ alignItems: 'center', flexGrow: 1, minWidth: 220 }}
          >
            <IconButton
              onClick={() => shift(-1)}
              aria-label="Rango anterior"
              sx={{ flexShrink: 0 }}
            >
              <MaterialSymbol name="chevron_left" size={20} />
            </IconButton>
            <Box sx={{ minWidth: 0, flexGrow: 1, textAlign: 'center' }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 700, lineHeight: 1.3 }}>
                {formatRange(mode, from, to)}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {mode === 'day' ? 'Un día' : 'Semana completa'}
              </Typography>
            </Box>
            <IconButton
              onClick={() => shift(1)}
              aria-label="Rango siguiente"
              sx={{ flexShrink: 0 }}
            >
              <MaterialSymbol name="chevron_right" size={20} />
            </IconButton>
          </Stack>

          <ToggleButtonGroup
            size="small"
            exclusive
            value={mode}
            aria-label="Rango de la agenda"
            onChange={(_event, next: AgendaMode | null) => changeMode(next)}
            sx={{ flexShrink: 0 }}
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
            sx={{ m: 0, flexShrink: 0 }}
          />
        </CardContent>
      </Card>

      <Box
        sx={{
          display: 'grid',
          gap: { xs: 1, sm: 2 },
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
        }}
      >
        <KpiCard label="Sesiones" value={String(sessions.length)} hint="en el rango" />
        <KpiCard label="Inscriptos" value={String(totalBooked)} hint="socios anotados" />
        <KpiCard label="Cupos libres" value={String(totalFree)} hint="para reservar" />
      </Box>

      <QueryStateBoundary
        isLoading={sessionsQuery.isLoading}
        error={sessionsQuery.error}
        isEmpty={sessions.length === 0}
        emptyMessage="No hay sesiones asignadas en este rango."
        onRetry={() => void sessionsQuery.refetch()}
      >
        <Box
          sx={{
            display: 'grid',
            gap: { xs: 1.5, md: 2.5 },
            alignItems: 'start',
            gridTemplateColumns: {
              xs: 'minmax(0, 1fr)',
              md: 'minmax(0, 1.15fr) minmax(0, 1fr)',
            },
          }}
        >
          <Stack role="list" aria-label="Sesiones del rango" spacing={1.5}>
            {sessions.map((session) => (
              <Box key={session.id} role="listitem">
                <SessionCard
                  session={session}
                  activityName={sessionActivityName(session, activityNames)}
                  selected={session.id === selected?.id}
                  interactive={isDesktop}
                  onSelect={() => selectSession(session)}
                  onOpenRoster={() => openRoster(session)}
                />
              </Box>
            ))}
          </Stack>

          {isDesktop && selected ? (
            <Box
              component="aside"
              aria-label="Inscriptos de la sesión seleccionada"
              sx={{
                position: 'sticky',
                top: DESKTOP_STICKY_TOP,
                alignSelf: 'start',
                minWidth: 0,
              }}
            >
              <SessionsRosterPanel
                session={selected}
                activityName={sessionActivityName(selected, activityNames)}
                onFeedback={setToast}
              />
            </Box>
          ) : null}
        </Box>
      </QueryStateBoundary>

      {!isDesktop ? (
        <BottomSheet
          open={sheetSession !== null}
          title={`Inscriptos — ${sessionActivityName(sheetSession, activityNames)}`}
          onClose={closeSheet}
          footer={
            <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button onClick={closeSheet}>Cerrar</Button>
            </Box>
          }
        >
          {sheetSession ? (
            <Stack spacing={2}>
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                <Typography
                  variant="h5"
                  component="p"
                  sx={{
                    fontFamily: theme.tokens.font.headline,
                    fontWeight: 700,
                    lineHeight: 1,
                  }}
                >
                  {formatSessionClock(sheetSession.startAt, sheetSession.timezone)}
                </Typography>
                <StateBadge state={sessionState(sheetSession)} />
              </Stack>
              <Typography variant="body2" color="text.secondary">
                {formatSessionTime(sheetSession.startAt, sheetSession.timezone)}
              </Typography>
              <SessionRoster
                sessionId={sheetSession.id}
                startAt={sheetSession.startAt}
                endAt={sheetSession.endAt}
                onFeedback={setToast}
                attendedLabel="Presente"
                availableSpots={sheetSession.availableSpots}
              />
            </Stack>
          ) : null}
        </BottomSheet>
      ) : null}

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Stack>
  );
}
