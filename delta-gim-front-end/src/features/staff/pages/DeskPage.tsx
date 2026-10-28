import { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import InputAdornment from '@mui/material/InputAdornment';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { Toast, type ToastMessage } from '../../../components/ui/Toast';
import { ApiError } from '../../../lib/api-client';
import { useActivities } from '../../activities/hooks';
import { roleLabel } from '../../auth/roles';
import { useAgenda } from '../../sessions/hooks';
import type { Session } from '../../sessions/types';
import { useUsers } from '../../users/hooks';
import type { UserSummary } from '../../users/types';
import { ForbiddenState } from '../components/ForbiddenState';
import { QueryStateBoundary } from '../components/QueryStateBoundary';
import { SessionRoster } from '../components/SessionRoster';
import { StatusChip } from '../components/StatusChip';
import { formatDayLabel, formatSessionClock, formatSessionTime, todayKey } from '../lib/agenda';

const MIN_SEARCH_LENGTH = 2;

function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}

function initialOf(name: string): string {
  return name.trim().charAt(0).toUpperCase() || '?';
}

function occupancyOf(booked: number, capacity: number): number | null {
  return capacity > 0 ? booked / capacity : null;
}

function percentOf(rate: number | null): number {
  return rate === null ? 0 : Math.round(rate * 100);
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
            fontSize: { xs: 10, sm: 12 },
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
  readonly selected: boolean;
  readonly onSelect: () => void;
}

/** Departure-board style class card: the clock is the hero, occupancy the detail. */
function SessionCard({ session, activityName, coachName, selected, onSelect }: SessionCardProps) {
  const theme = useTheme();
  const { color } = theme.tokens;
  const cancelled = session.status === 'cancelled';
  const occupancy = occupancyOf(session.bookedCount, session.capacity);

  return (
    <Card
      sx={{
        flex: '0 0 auto',
        minWidth: { xs: 172, sm: 204 },
        scrollSnapAlign: 'start',
        borderStyle: cancelled ? 'dashed' : 'solid',
        borderColor: selected ? color.primaryContainer : color.outlineVariant,
        bgcolor: selected ? alpha(color.primaryContainer, 0.12) : color.surfaceContainerLow,
        opacity: cancelled ? 0.64 : 1,
        transition: 'border-color 150ms ease, background-color 150ms ease',
        '&:hover': {
          borderColor: selected ? color.primaryContainer : alpha(color.primaryContainer, 0.5),
        },
      }}
    >
      <CardActionArea onClick={onSelect} aria-pressed={selected} sx={{ height: '100%' }}>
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
            {cancelled ? <StatusChip label="Cancelada" tone="error" /> : null}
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

          <Stack
            direction="row"
            spacing={0.5}
            sx={{ alignItems: 'center', color: 'text.secondary' }}
          >
            <MaterialSymbol name="person" size={14} />
            <Typography variant="caption" noWrap>
              {coachName ?? 'Sin coach asignado'}
            </Typography>
          </Stack>
        </CardContent>
      </CardActionArea>
    </Card>
  );
}

interface MemberCardProps {
  readonly user: UserSummary;
}

/** Compact directory result: identity first, role chips as secondary metadata. */
function MemberCard({ user }: MemberCardProps) {
  const theme = useTheme();
  const { color } = theme.tokens;

  return (
    <Card sx={{ bgcolor: color.surfaceContainerLow }}>
      <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
          <Avatar
            aria-hidden
            sx={{
              width: 36,
              height: 36,
              fontSize: 15,
              fontWeight: 700,
              color: color.primaryContainer,
              bgcolor: alpha(color.primaryContainer, 0.14),
              border: `1px solid ${alpha(color.primaryContainer, 0.35)}`,
            }}
          >
            {initialOf(user.name)}
          </Avatar>
          <Box sx={{ minWidth: 0, flexGrow: 1 }}>
            <Typography variant="subtitle2" noWrap sx={{ fontWeight: 700 }}>
              {user.name}
            </Typography>
            <Typography variant="caption" color="text.secondary" noWrap component="p">
              {user.email}
            </Typography>
          </Box>
          <Stack
            direction="row"
            spacing={0.5}
            sx={{ flexWrap: 'wrap', justifyContent: 'flex-end', flexShrink: 0 }}
          >
            {user.roles.map((role) => (
              <Chip key={role} size="small" variant="outlined" label={roleLabel(role)} />
            ))}
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}

interface SelectedSessionPanelProps {
  readonly session: Session;
  readonly activityName: string;
  readonly coachName: string | null;
  readonly onFeedback: (toast: ToastMessage) => void;
}

function SelectedSessionPanel({
  session,
  activityName,
  coachName,
  onFeedback,
}: SelectedSessionPanelProps) {
  const theme = useTheme();
  const { color } = theme.tokens;
  const cancelled = session.status === 'cancelled';
  const occupancy = occupancyOf(session.bookedCount, session.capacity);
  const progress = percentOf(occupancy);

  return (
    <Box component="section" aria-label="Sesión seleccionada">
      <Card sx={{ bgcolor: color.surfaceContainerLow }}>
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
                {cancelled ? <StatusChip label="Cancelada" tone="error" /> : null}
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
        <SessionRoster sessionId={session.id} onFeedback={onFeedback} />
      </Box>
    </Box>
  );
}

/** Reception workspace: today's rail, member lookup, inline roster and check-in. */
export function DeskPage() {
  const theme = useTheme();
  const { color } = theme.tokens;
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
      <Box>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <Typography variant="h4" component="h1">
            Recepción
          </Typography>
          <Chip
            label={`HOY · ${formatDayLabel(today)}`}
            size="small"
            variant="outlined"
            sx={{
              height: 24,
              fontWeight: 700,
              letterSpacing: '0.06em',
              color: color.primaryContainer,
              borderColor: alpha(color.primaryContainer, 0.45),
              bgcolor: alpha(color.primaryContainer, 0.1),
            }}
          />
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Clases de hoy, check-in y búsqueda de socios.
        </Typography>
      </Box>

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
            <MetricCard label="Clases hoy" value={String(scheduled.length)} hint="programadas" />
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
                Clases de hoy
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
                      activityName={activityNames.get(session.activityId) ?? 'Actividad sin nombre'}
                      coachName={coachNames.get(session.coachId ?? '') ?? null}
                      selected={session.id === selectedId}
                      onSelect={() => setSelectedId(session.id)}
                    />
                  </Box>
                ))}
              </Box>
            )}
          </Box>

          {selected ? (
            <SelectedSessionPanel
              session={selected}
              activityName={activityNames.get(selected.activityId) ?? 'Sesión'}
              coachName={coachNames.get(selected.coachId ?? '') ?? null}
              onFeedback={setToast}
            />
          ) : sessions.length > 0 ? (
            <Alert severity="info">Selecciona una sesión para ver sus inscriptos.</Alert>
          ) : null}
        </Stack>
      </QueryStateBoundary>

      <Box component="section" aria-label="Búsqueda de socios">
        <Typography variant="h6" component="h2" sx={{ fontWeight: 700, mb: 1 }}>
          Búsqueda de socios
        </Typography>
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
                {matches.map((user) => (
                  <MemberCard key={user.id} user={user} />
                ))}
              </Box>
            </QueryStateBoundary>
          )}
        </Box>
      </Box>

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Stack>
  );
}
