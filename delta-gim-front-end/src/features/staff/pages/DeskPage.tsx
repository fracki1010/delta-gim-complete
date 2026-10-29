import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Divider from '@mui/material/Divider';
import InputAdornment from '@mui/material/InputAdornment';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { alpha, keyframes, useTheme } from '@mui/material/styles';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { Toast, type ToastMessage } from '../../../components/ui/Toast';
import { ApiError } from '../../../lib/api-client';
import { useActivities } from '../../activities/hooks';
import { useAuth } from '../../auth/hooks';
import { hasAnyRole } from '../../auth/roles';
import { useAgenda } from '../../sessions/hooks';
import type { Session } from '../../sessions/types';
import { useUsers } from '../../users/hooks';
import { BookOnBehalfDialog } from '../components/BookOnBehalfDialog';
import { ForbiddenState } from '../components/ForbiddenState';
import { MemberCard } from '../components/MemberCard';
import { QueryStateBoundary } from '../components/QueryStateBoundary';
import { SessionRoster } from '../components/SessionRoster';
import { StatusChip, type StatusTone } from '../components/StatusChip';
import {
  formatDayShort,
  formatSessionClock,
  formatSessionTime,
  sessionState,
  todayKey,
  type SessionState,
} from '../lib/agenda';

const MIN_SEARCH_LENGTH = 2;

// The scanner pulls in the camera decoder only when reception opens it.
const MemberQrScannerDialog = lazy(() => import('../components/MemberQrScannerDialog'));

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

const STATE_META: Record<SessionState, { readonly label: string; readonly tone: StatusTone }> = {
  live: { label: 'En curso', tone: 'success' },
  upcoming: { label: 'Próxima', tone: 'warning' },
  finished: { label: 'Finalizada', tone: 'default' },
  cancelled: { label: 'Cancelada', tone: 'error' },
};

function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}

function occupancyOf(booked: number, capacity: number): number | null {
  return capacity > 0 ? booked / capacity : null;
}

function percentOf(rate: number | null): number {
  return rate === null ? 0 : Math.round(rate * 100);
}

/** Re-render the clock-derived states without a manual refresh. */
function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);

  return now;
}

/** Small pulsing dot that signals a live system or an in-progress session. */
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

function StateBadge({ state }: { readonly state: SessionState }) {
  const meta = STATE_META[state];

  return (
    <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', flexShrink: 0 }}>
      {state === 'live' ? <LiveDot /> : null}
      <StatusChip label={meta.label} tone={meta.tone} />
    </Stack>
  );
}

interface StatusStripProps {
  readonly dateLabel: string;
  readonly syncing: boolean;
  readonly onSync: () => void;
}

/** Compact system line above the page title: health, date and a manual sync. */
function StatusStrip({ dateLabel, syncing, onSync }: StatusStripProps) {
  const theme = useTheme();
  const { color } = theme.tokens;

  return (
    <Card
      sx={{
        borderRadius: 999,
        bgcolor: alpha(color.surfaceContainerLow, 0.6),
        borderColor: alpha(color.outlineVariant, 0.7),
      }}
    >
      <Stack
        direction="row"
        spacing={1}
        sx={{
          alignItems: 'center',
          flexWrap: 'wrap',
          rowGap: 0.5,
          px: { xs: 1.5, sm: 2 },
          py: 0.75,
        }}
      >
        <LiveDot />
        <Typography variant="caption" sx={{ fontWeight: 700, letterSpacing: '0.04em' }}>
          Sistema activo
        </Typography>
        <Divider
          orientation="vertical"
          flexItem
          sx={{ borderColor: alpha(color.outlineVariant, 0.8), my: 0.25 }}
        />
        <Typography variant="caption" color="text.secondary">
          {dateLabel}
        </Typography>
        <Box sx={{ flexGrow: 1 }} />
        <Button
          size="small"
          variant="text"
          onClick={onSync}
          disabled={syncing}
          startIcon={<MaterialSymbol name="sync" size={16} />}
          sx={{ color: 'text.secondary' }}
        >
          Sincronizar
        </Button>
      </Stack>
    </Card>
  );
}

interface MetricCardProps {
  readonly label: string;
  readonly value: string;
  readonly hint: string;
}

function MetricCard({ label, value, hint }: MetricCardProps) {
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
        <Typography variant="h5" component="p" sx={{ fontWeight: 700, lineHeight: 1.15 }}>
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
  readonly coachName: string | null;
  readonly state: SessionState;
  readonly selected: boolean;
  readonly onSelect: () => void;
}

/** Departure-board style class card: the clock is the hero, occupancy the detail. */
function SessionCard({
  session,
  activityName,
  coachName,
  state,
  selected,
  onSelect,
}: SessionCardProps) {
  const theme = useTheme();
  const { color } = theme.tokens;
  const cancelled = state === 'cancelled';
  const occupancy = occupancyOf(session.bookedCount, session.capacity);
  const freeSeats = session.availableSpots;

  return (
    <Card
      sx={{
        flex: '0 0 auto',
        minWidth: { xs: 200, sm: 236 },
        scrollSnapAlign: 'start',
        borderStyle: cancelled ? 'dashed' : 'solid',
        background: selected
          ? `linear-gradient(145deg, ${alpha(color.primaryContainer, 0.16)}, ${color.surfaceContainerLow} 72%)`
          : color.surfaceContainerLow,
        borderColor: selected ? alpha(color.primaryContainer, 0.8) : color.outlineVariant,
        boxShadow: selected ? `inset 0 0 0 1px ${alpha(color.primaryContainer, 0.35)}` : 'none',
        opacity: cancelled ? 0.7 : 1,
        transition: 'border-color 150ms ease, background 150ms ease',
        '&:hover': {
          borderColor: selected
            ? alpha(color.primaryContainer, 0.8)
            : alpha(color.primaryContainer, 0.5),
        },
      }}
    >
      <CardContent
        sx={{
          p: 1.75,
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          gap: 1,
          '&:last-child': { pb: 1.75 },
        }}
      >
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
            }}
          >
            {formatSessionClock(session.startAt, session.timezone)}
          </Typography>
          <StateBadge state={state} />
        </Stack>

        <Typography
          variant="subtitle2"
          noWrap
          sx={{
            fontWeight: 600,
            textDecoration: cancelled ? 'line-through' : 'none',
          }}
        >
          {activityName}
        </Typography>

        <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', color: 'text.secondary' }}>
          <MaterialSymbol name="person" size={14} />
          <Typography variant="caption" noWrap>
            {coachName ?? 'Sin coach asignado'}
          </Typography>
        </Stack>

        <Stack
          direction="row"
          sx={{ alignItems: 'baseline', justifyContent: 'space-between', mt: 'auto' }}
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
          value={percentOf(occupancy)}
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

        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <Typography variant="caption" color="text.secondary">
            {freeSeats > 0 ? `${freeSeats} ${freeSeats === 1 ? 'libre' : 'libres'}` : 'Sin cupos'}
          </Typography>
          <Button
            size="small"
            variant={selected ? 'contained' : 'outlined'}
            aria-pressed={selected}
            aria-label={`Ver lista (${session.bookedCount}) de ${activityName}`}
            onClick={onSelect}
          >
            Ver lista ({session.bookedCount})
          </Button>
        </Stack>
      </CardContent>
    </Card>
  );
}

interface SelectedSessionPanelProps {
  readonly session: Session;
  readonly activityName: string;
  readonly coachName: string | null;
  readonly state: SessionState;
  readonly canBookOnBehalf: boolean;
  readonly onFeedback: (toast: ToastMessage) => void;
}

function SelectedSessionPanel({
  session,
  activityName,
  coachName,
  state,
  canBookOnBehalf,
  onFeedback,
}: SelectedSessionPanelProps) {
  const theme = useTheme();
  const { color } = theme.tokens;
  const cancelled = state === 'cancelled';
  const occupancy = occupancyOf(session.bookedCount, session.capacity);
  const progress = percentOf(occupancy);
  const [addOpen, setAddOpen] = useState(false);

  return (
    <Box component="section" aria-label="Sesión seleccionada">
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
            direction={{ xs: 'column', sm: 'row' }}
            spacing={2}
            sx={{ justifyContent: 'space-between', alignItems: { xs: 'flex-start', sm: 'center' } }}
          >
            <Box sx={{ minWidth: 0 }}>
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 0.5 }}>
                <Typography
                  variant="h3"
                  component="p"
                  sx={{
                    fontFamily: theme.tokens.font.headline,
                    fontWeight: 700,
                    lineHeight: 1,
                    letterSpacing: '-0.02em',
                  }}
                >
                  {formatSessionClock(session.startAt, session.timezone)}
                </Typography>
                <StateBadge state={state} />
              </Stack>
              <Typography variant="h6" component="h2" sx={{ fontWeight: 700 }}>
                {activityName}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {formatSessionTime(session.startAt, session.timezone)} ·{' '}
                {coachName ?? 'Sin coach asignado'}
              </Typography>
            </Box>

            <Stack
              sx={{
                alignItems: { xs: 'flex-start', sm: 'flex-end' },
                textAlign: { xs: 'left', sm: 'right' },
                flexShrink: 0,
              }}
            >
              <Typography variant="overline" color="text.secondary" sx={{ lineHeight: 1.2 }}>
                Ocupación
              </Typography>
              <Typography variant="h5" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
                {session.bookedCount}/{session.capacity}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {session.availableSpots} cupos libres
              </Typography>
            </Stack>
          </Stack>

          <LinearProgress
            variant="determinate"
            value={progress}
            aria-label={`Ocupación de ${activityName}`}
            sx={{
              mt: 2,
              height: 6,
              borderRadius: 999,
              bgcolor: color.surfaceContainerHigh,
              '& .MuiLinearProgress-bar': {
                borderRadius: 999,
                backgroundColor: cancelled ? color.surfaceContainerHighest : color.primaryContainer,
              },
            }}
          />
        </CardContent>
      </Card>

      <Box sx={{ mt: 2 }}>
        <SessionRoster
          sessionId={session.id}
          onFeedback={onFeedback}
          attendedLabel="Presente"
          availableSpots={session.availableSpots}
          onAddMember={canBookOnBehalf ? () => setAddOpen(true) : undefined}
        />
      </Box>

      <BookOnBehalfDialog
        open={addOpen}
        sessionId={session.id}
        onClose={() => setAddOpen(false)}
        onFeedback={onFeedback}
      />
    </Box>
  );
}

/** Reception workspace: today's rail, member lookup, inline roster and check-in. */
export function DeskPage() {
  const [today] = useState(todayKey);
  const now = useNow();
  const { roles } = useAuth();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  const sessionsQuery = useAgenda(today, today, { includeCancelled: true });
  const activitiesQuery = useActivities(true);
  const coachesQuery = useUsers({ roles: ['coach'], limit: 50 });
  const lookupQuery = useUsers(
    { search, roles: ['member'], limit: 20 },
    search.trim().length >= MIN_SEARCH_LENGTH,
  );

  const sessions = useMemo(() => {
    const list = [...(sessionsQuery.data ?? [])];
    return list.sort(
      (left, right) =>
        Date.parse(left.startAt) - Date.parse(right.startAt) || left.id.localeCompare(right.id),
    );
  }, [sessionsQuery.data]);

  const selected = sessions.find((session) => session.id === selectedId) ?? null;
  const activityNames = new Map((activitiesQuery.data ?? []).map((item) => [item.id, item.name]));
  const coachNames = new Map((coachesQuery.data ?? []).map((coach) => [coach.id, coach.name]));
  // Inactive accounts are not useful at the desk; the server already scopes tenants.
  const matches = (lookupQuery.data ?? []).filter((user) => user.status === 'active');

  const scheduled = sessions.filter((session) => session.status === 'scheduled');
  const reservationsToday = scheduled.reduce((sum, session) => sum + session.bookedCount, 0);
  const spotsToday = scheduled.reduce((sum, session) => sum + session.availableSpots, 0);

  const syncing = sessionsQuery.isFetching || activitiesQuery.isFetching || coachesQuery.isFetching;
  // Only reception and admin may add a member on their behalf; coaches keep the
  // self-service flow and the roster's attendance actions.
  const canBookOnBehalf = hasAnyRole(roles, ['reception', 'admin']);

  const syncAll = () => {
    void sessionsQuery.refetch();
    void activitiesQuery.refetch();
    void coachesQuery.refetch();
    if (search.trim().length >= MIN_SEARCH_LENGTH) {
      void lookupQuery.refetch();
    }
  };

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

  return (
    <Stack spacing={3}>
      <StatusStrip dateLabel={formatDayShort(today)} syncing={syncing} onSync={syncAll} />

      <Box>
        <Typography variant="h4" component="h1">
          Recepción
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Clases de hoy, check-in y búsqueda de socios.
        </Typography>
      </Box>

      <Box
        sx={{
          display: 'grid',
          gap: 3,
          gridTemplateColumns: {
            xs: 'minmax(0, 1fr)',
            // Desktop splits the desk into two workspaces: the day agenda on
            // the left, member lookup and the selected roster on the right.
            lg: 'minmax(0, 1.15fr) minmax(0, 0.85fr)',
          },
          alignItems: 'start',
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <QueryStateBoundary
            isLoading={sessionsQuery.isLoading}
            error={sessionsQuery.error}
            onRetry={() => void sessionsQuery.refetch()}
          >
            <Stack spacing={3}>
              <Box
                sx={{
                  display: 'grid',
                  gap: { xs: 1, sm: 2 },
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                }}
              >
                <MetricCard
                  label="Sesiones hoy"
                  value={String(scheduled.length)}
                  hint="programadas"
                />
                <MetricCard
                  label="Reservas hoy"
                  value={String(reservationsToday)}
                  hint="socios anotados"
                />
                <MetricCard label="Cupos libres" value={String(spotsToday)} hint="para reservar" />
              </Box>

              <Box component="section" aria-label="Clases de hoy">
                <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline', mb: 1 }}>
                  <Typography variant="h6" component="h2" sx={{ fontWeight: 700 }}>
                    Hoy
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Desliza para ver más
                  </Typography>
                </Stack>

                {sessions.length === 0 ? (
                  <Alert severity="info">No hay sesiones programadas para hoy.</Alert>
                ) : (
                  <Box
                    role="list"
                    aria-label="Sesiones de hoy"
                    sx={{
                      display: 'flex',
                      gap: 1.5,
                      overflowX: 'auto',
                      px: 0.5,
                      py: 0.5,
                      mx: -0.5,
                      scrollSnapType: 'x proximity',
                      scrollbarWidth: 'none',
                      '&::-webkit-scrollbar': { display: 'none' },
                    }}
                  >
                    {sessions.map((session) => (
                      <Box key={session.id} role="listitem" sx={{ display: 'flex' }}>
                        <SessionCard
                          session={session}
                          activityName={
                            activityNames.get(session.activityId) ?? 'Actividad sin nombre'
                          }
                          coachName={coachNames.get(session.coachId ?? '') ?? null}
                          state={sessionState(session, now)}
                          selected={session.id === selectedId}
                          onSelect={() => setSelectedId(session.id)}
                        />
                      </Box>
                    ))}
                  </Box>
                )}

                {selected ? null : sessions.length > 0 ? (
                  <Alert severity="info" sx={{ mt: 1.5 }}>
                    Selecciona una sesión para ver sus inscriptos.
                  </Alert>
                ) : null}
              </Box>
            </Stack>
          </QueryStateBoundary>
        </Box>

        <Stack spacing={3} sx={{ minWidth: 0 }}>
          <Box component="section" aria-label="Búsqueda de socios">
            <Stack
              direction="row"
              spacing={1}
              sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1 }}
            >
              <Typography variant="h6" component="h2" sx={{ fontWeight: 700 }}>
                Búsqueda de socios
              </Typography>
              <Button
                size="small"
                variant="outlined"
                onClick={() => setScannerOpen(true)}
                startIcon={<MaterialSymbol name="qr_code_scanner" size={16} />}
                sx={{ flexShrink: 0 }}
              >
                Escanear QR
              </Button>
            </Stack>
            <TextField
              label="Buscar un socio"
              placeholder="Nombre o correo"
              size="small"
              fullWidth
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <MaterialSymbol name="search" size={18} />
                    </InputAdornment>
                  ),
                },
              }}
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
                  <Box
                    sx={{
                      display: 'grid',
                      gap: 1,
                      gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
                    }}
                  >
                    {matches.map((user, index) => (
                      <MemberCard
                        key={user.id}
                        user={user}
                        featured={index === 0}
                        onFeedback={setToast}
                      />
                    ))}
                  </Box>
                </QueryStateBoundary>
              )}
            </Box>
          </Box>

          {selected ? (
            <SelectedSessionPanel
              session={selected}
              activityName={activityNames.get(selected.activityId) ?? 'Sesión'}
              coachName={coachNames.get(selected.coachId ?? '') ?? null}
              state={sessionState(selected, now)}
              canBookOnBehalf={canBookOnBehalf}
              onFeedback={setToast}
            />
          ) : null}
        </Stack>
      </Box>

      {scannerOpen ? (
        <Suspense fallback={null}>
          <MemberQrScannerDialog open onClose={() => setScannerOpen(false)} onFeedback={setToast} />
        </Suspense>
      ) : null}

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Stack>
  );
}
