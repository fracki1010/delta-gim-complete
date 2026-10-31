import { useMemo } from 'react';
import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Paper from '@mui/material/Paper';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { memberContentMaxWidth } from '../../../layouts/memberContent';
import { addDaysToKey, startOfWeek } from '../../booking/lib/dates';
import { useAgenda } from '../../sessions/hooks';
import type { Session } from '../../sessions/types';

/** One coach teaching in the loaded week, with the classes still ahead. */
export interface CoachSummary {
  readonly id: string;
  readonly name: string;
  readonly avatarUrl: string | null;
  readonly classCount: number;
  readonly nextStartAt: string;
  readonly timezone: string;
}

function initialOf(name: string): string {
  return name.trim().charAt(0).toUpperCase() || '?';
}

/**
 * Collapse the current week of sessions into one row per coach. Only scheduled
 * classes that have not started yet count, so the card always describes what is
 * still ahead.
 */
export function summarizeCoaches(
  sessions: readonly Session[],
  now: number = Date.now(),
): CoachSummary[] {
  const byCoach = new Map<string, CoachSummary>();

  for (const session of sessions) {
    const coach = session.coach;
    if (session.status !== 'scheduled' || !coach) continue;

    const start = Date.parse(session.startAt);
    if (!Number.isFinite(start) || start < now) continue;

    const existing = byCoach.get(coach.id);
    if (!existing) {
      byCoach.set(coach.id, {
        id: coach.id,
        name: coach.name,
        avatarUrl: coach.avatarUrl,
        classCount: 1,
        nextStartAt: session.startAt,
        timezone: session.timezone,
      });
      continue;
    }

    byCoach.set(coach.id, {
      ...existing,
      classCount: existing.classCount + 1,
      ...(start < Date.parse(existing.nextStartAt)
        ? { nextStartAt: session.startAt, timezone: session.timezone }
        : {}),
    });
  }

  return [...byCoach.values()].sort(
    (left, right) =>
      Date.parse(left.nextStartAt) - Date.parse(right.nextStartAt) ||
      left.name.localeCompare(right.name),
  );
}

/** Local label for the next class instant in the session's zone. */
function formatNextClass(summary: CoachSummary): string {
  const start = new Date(summary.nextStartAt);
  const day = new Intl.DateTimeFormat('es-AR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: summary.timezone,
  }).format(start);
  const time = new Intl.DateTimeFormat('es-AR', {
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: summary.timezone,
  }).format(start);
  return `${day} · ${time}`;
}

function countLabel(classCount: number): string {
  return classCount === 1 ? '1 clase esta semana' : `${classCount} clases esta semana`;
}

function CoachCardSkeleton() {
  const theme = useTheme();

  return (
    <Card
      data-testid="coach-skeleton"
      elevation={0}
      sx={{ bgcolor: theme.tokens.color.surfaceContainerLow, border: 1, borderColor: 'divider' }}
    >
      <CardContent>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
          <Skeleton variant="circular" width={48} height={48} />
          <Box sx={{ flexGrow: 1 }}>
            <Skeleton width="45%" height={22} />
            <Skeleton width="65%" height={18} />
          </Box>
        </Stack>
      </CardContent>
    </Card>
  );
}

/** Coach: the member's coaches for the current week, derived from the agenda. */
export function CoachPage() {
  const theme = useTheme();

  // The agenda endpoint answers the whole visible week, so one query covers
  // every coach without a dedicated endpoint.
  const weekStart = startOfWeek();
  const weekEnd = addDaysToKey(weekStart, 6);
  const agenda = useAgenda(weekStart, weekEnd);

  const coaches = useMemo(() => summarizeCoaches(agenda.data ?? []), [agenda.data]);
  const showSkeletons = agenda.isPending;
  const isEmpty = !showSkeletons && !agenda.isError && coaches.length === 0;

  return (
    <Box
      sx={{
        px: { xs: 2, md: 4 },
        py: 2,
        mx: 'auto',
        maxWidth: memberContentMaxWidth,
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
      }}
    >
      <Box>
        <Typography variant="h5" component="h1">
          Tus coaches
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Los entrenadores que te acompañan esta semana.
        </Typography>
      </Box>

      {agenda.isError ? (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={() => void agenda.refetch()}>
              Reintentar
            </Button>
          }
        >
          No pudimos cargar tus coaches.
        </Alert>
      ) : showSkeletons ? (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: {
              xs: '1fr',
              md: 'repeat(2, minmax(0, 1fr))',
              lg: 'repeat(3, minmax(0, 1fr))',
            },
            gap: 1.5,
          }}
        >
          {[0, 1].map((index) => (
            <CoachCardSkeleton key={index} />
          ))}
        </Box>
      ) : isEmpty ? (
        <Paper
          data-testid="coach-empty"
          elevation={0}
          sx={{
            p: 3,
            textAlign: 'center',
            bgcolor: theme.tokens.color.surfaceContainerLow,
            border: 1,
            borderColor: 'divider',
            borderRadius: 3,
          }}
        >
          <MaterialSymbol name="sports" size={32} />
          <Typography variant="h6" sx={{ mt: 1 }}>
            Sin coaches esta semana
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Todavía no tenés clases con un coach esta semana.
          </Typography>
        </Paper>
      ) : (
        <Box
          component="section"
          aria-label="Tus coaches"
          sx={{
            display: 'grid',
            gridTemplateColumns: {
              xs: '1fr',
              md: 'repeat(2, minmax(0, 1fr))',
              lg: 'repeat(3, minmax(0, 1fr))',
            },
            gap: 1.5,
          }}
        >
          {coaches.map((coach) => (
            <Card
              key={coach.id}
              data-testid="coach-card"
              elevation={0}
              sx={{
                bgcolor: theme.tokens.color.surfaceContainerLow,
                border: 1,
                borderColor: 'divider',
              }}
            >
              <CardContent>
                <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
                  <Avatar
                    src={coach.avatarUrl ?? undefined}
                    alt=""
                    sx={{
                      width: 48,
                      height: 48,
                      bgcolor: 'primary.main',
                      color: 'primary.contrastText',
                      fontWeight: 700,
                    }}
                  >
                    {initialOf(coach.name)}
                  </Avatar>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="subtitle1" component="h2" noWrap>
                      {coach.name}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {countLabel(coach.classCount)}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" noWrap component="p">
                      Próxima clase: {formatNextClass(coach)}
                    </Typography>
                  </Box>
                </Stack>
              </CardContent>
            </Card>
          ))}
        </Box>
      )}
    </Box>
  );
}
