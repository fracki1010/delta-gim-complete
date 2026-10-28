import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import FormControlLabel from '@mui/material/FormControlLabel';
import InputAdornment from '@mui/material/InputAdornment';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { alpha, keyframes, useTheme } from '@mui/material/styles';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { Toast, describeMutationError, type ToastMessage } from '../../../components/ui/Toast';
import { ApiError } from '../../../lib/api-client';
import { useActivities } from '../../activities/hooks';
import { useAuth } from '../../auth/hooks';
import { hasAnyRole, roleLabel } from '../../auth/roles';
import { useAgenda } from '../../sessions/hooks';
import type { Session } from '../../sessions/types';
import { usePayMembership, useUpdateMedical, useUsers } from '../../users/hooks';
import type { MembershipState, MedicalState, UserSummary } from '../../users/types';
import { BookOnBehalfDialog } from '../components/BookOnBehalfDialog';
import { FormDialog } from '../components/FormDialog';
import { ForbiddenState } from '../components/ForbiddenState';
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

const MEMBERSHIP_META: Record<
  MembershipState['status'],
  { readonly label: string; readonly tone: StatusTone }
> = {
  none: { label: 'Sin cuota', tone: 'default' },
  active: { label: 'Al día', tone: 'success' },
  expired: { label: 'Vencida', tone: 'error' },
};

const MEDICAL_META: Record<
  MedicalState['status'],
  { readonly label: string; readonly tone: StatusTone }
> = {
  none: { label: 'Sin apto', tone: 'default' },
  valid: { label: 'Vigente', tone: 'success' },
  expired: { label: 'Vencido', tone: 'error' },
};

const EXPIRY_FORMAT = new Intl.DateTimeFormat('es-AR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Calendar date plus a one-day grace so the certificate covers the whole day. */
function medicalExpiryIso(date: string): string {
  return `${date}T23:59:59.999Z`;
}

/** `YYYY-MM-DD` slice for a native date input; ISO strings are UTC-based. */
function toDateInputValue(iso: string | null): string {
  return iso ? iso.slice(0, 10) : '';
}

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
          sx={{ minHeight: 32, color: 'text.secondary' }}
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
            sx={{ minHeight: 36 }}
          >
            Ver lista ({session.bookedCount})
          </Button>
        </Stack>
      </CardContent>
    </Card>
  );
}

interface MemberStatusRowProps {
  readonly label: string;
  readonly chipLabel: string;
  readonly tone: StatusTone;
  readonly detail: string | null;
  readonly action: ReactNode;
}

/** One compact profile line: label, derived status and the desk action. */
function MemberStatusRow({ label, chipLabel, tone, detail, action }: MemberStatusRowProps) {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5 }}>
      <Typography variant="caption" color="text.secondary" sx={{ minWidth: 76, fontWeight: 600 }}>
        {label}
      </Typography>
      <StatusChip label={chipLabel} tone={tone} />
      {detail ? (
        <Typography variant="caption" color="text.secondary">
          {detail}
        </Typography>
      ) : null}
      <Box sx={{ flexGrow: 1 }} />
      {action}
    </Stack>
  );
}

interface MedicalDialogProps {
  readonly open: boolean;
  readonly expiresAt: string | null;
  readonly isSaving: boolean;
  readonly error: string | null;
  readonly onClose: () => void;
  readonly onSave: (expiresAt: string | null) => void;
}

/** Date picker plus a shortcut to clear the certificate. */
function MedicalDialog({ open, expiresAt, isSaving, error, onClose, onSave }: MedicalDialogProps) {
  const [date, setDate] = useState(() => toDateInputValue(expiresAt));
  const [noMedical, setNoMedical] = useState(expiresAt === null);

  useEffect(() => {
    if (!open) return;
    setDate(toDateInputValue(expiresAt));
    setNoMedical(expiresAt === null);
  }, [open, expiresAt]);

  return (
    <FormDialog
      open={open}
      title="Actualizar apto médico"
      submitLabel={isSaving ? 'Guardando…' : 'Guardar'}
      isSubmitting={isSaving}
      error={error}
      onClose={onClose}
      onSubmit={() => onSave(noMedical ? null : medicalExpiryIso(date))}
    >
      <Stack spacing={1.5} sx={{ pt: 1 }}>
        <TextField
          label="Vence"
          type="date"
          size="small"
          fullWidth
          required={!noMedical}
          disabled={noMedical}
          value={date}
          onChange={(event) => setDate(event.target.value)}
          slotProps={{ inputLabel: { shrink: true } }}
        />
        <FormControlLabel
          control={
            <Checkbox
              checked={noMedical}
              onChange={(event) => setNoMedical(event.target.checked)}
            />
          }
          label="Sin apto"
        />
      </Stack>
    </FormDialog>
  );
}

interface MemberCardProps {
  readonly user: UserSummary;
  readonly featured?: boolean;
  readonly onFeedback: (toast: ToastMessage) => void;
}

/** Directory result: identity, fee and certificate state plus desk actions. */
function MemberCard({ user, featured = false, onFeedback }: MemberCardProps) {
  const theme = useTheme();
  const { color } = theme.tokens;
  const active = user.status === 'active';
  const pay = usePayMembership();
  const medical = useUpdateMedical();
  const [medicalOpen, setMedicalOpen] = useState(false);

  const membershipMeta = MEMBERSHIP_META[user.membership.status];
  const medicalMeta = MEDICAL_META[user.medical.status];
  const membershipDetail = user.membership.dueDate
    ? `vence ${EXPIRY_FORMAT.format(new Date(user.membership.dueDate))}`
    : null;
  const medicalDetail = user.medical.expiresAt
    ? `vence ${EXPIRY_FORMAT.format(new Date(user.medical.expiresAt))}`
    : null;

  const handlePay = () => {
    pay.mutate(user.id, {
      onSuccess: () => onFeedback({ message: 'Cuota registrada.', severity: 'success' }),
      onError: (error) => onFeedback({ message: describeMutationError(error), severity: 'error' }),
    });
  };

  const openMedical = () => {
    medical.reset();
    setMedicalOpen(true);
  };

  const saveMedical = (expiresAt: string | null) => {
    medical.mutate(
      { id: user.id, expiresAt },
      {
        onSuccess: () => {
          setMedicalOpen(false);
          onFeedback({ message: 'Apto médico actualizado.', severity: 'success' });
        },
      },
    );
  };

  return (
    <>
      <Card
        sx={{
          background: featured
            ? `linear-gradient(140deg, ${alpha(color.primaryContainer, 0.2)}, ${alpha(
                color.surfaceContainerLow,
                0.96,
              )} 68%)`
            : color.surfaceContainerLow,
          borderColor: featured ? alpha(color.primaryContainer, 0.55) : color.outlineVariant,
        }}
      >
        <CardContent sx={{ p: 1.75, '&:last-child': { pb: 1.75 } }}>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
            <Avatar
              aria-hidden
              sx={{
                width: 44,
                height: 44,
                fontSize: 17,
                fontWeight: 700,
                color: color.primaryContainer,
                bgcolor: alpha(color.primaryContainer, 0.14),
                border: `1px solid ${alpha(color.primaryContainer, 0.35)}`,
              }}
            >
              {initialOf(user.name)}
            </Avatar>
            <Box sx={{ minWidth: 0, flexGrow: 1 }}>
              <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', minWidth: 0 }}>
                <Typography variant="subtitle1" noWrap sx={{ fontWeight: 700, lineHeight: 1.3 }}>
                  {user.name}
                </Typography>
                <Chip
                  size="small"
                  variant="outlined"
                  label={user.memberNumber != null ? `#${user.memberNumber}` : '—'}
                  sx={{ flexShrink: 0, fontWeight: 700 }}
                />
              </Stack>
              <Typography variant="caption" color="text.secondary" noWrap component="p">
                {user.email}
              </Typography>
              <Stack direction="row" spacing={0.5} sx={{ flexWrap: 'wrap', rowGap: 0.5, mt: 0.75 }}>
                {user.roles.map((role) => (
                  <Chip key={role} size="small" variant="outlined" label={roleLabel(role)} />
                ))}
                <StatusChip
                  label={active ? 'Activo' : 'Deshabilitado'}
                  tone={active ? 'success' : 'default'}
                />
              </Stack>
            </Box>
          </Stack>

          <Divider sx={{ my: 1.25 }} />

          <Stack spacing={0.75}>
            <MemberStatusRow
              label="Cuota"
              chipLabel={membershipMeta.label}
              tone={membershipMeta.tone}
              detail={membershipDetail}
              action={
                <Button
                  size="small"
                  variant="outlined"
                  disabled={pay.isPending}
                  onClick={handlePay}
                  startIcon={<MaterialSymbol name="payments" size={16} />}
                  sx={{ minHeight: 36 }}
                >
                  {pay.isPending ? 'Registrando…' : 'Marcar cuota pagada'}
                </Button>
              }
            />
            <MemberStatusRow
              label="Apto médico"
              chipLabel={medicalMeta.label}
              tone={medicalMeta.tone}
              detail={medicalDetail}
              action={
                <Button
                  size="small"
                  variant="outlined"
                  onClick={openMedical}
                  startIcon={<MaterialSymbol name="medical_services" size={16} />}
                  sx={{ minHeight: 36 }}
                >
                  Actualizar apto
                </Button>
              }
            />
          </Stack>
        </CardContent>
      </Card>

      <MedicalDialog
        open={medicalOpen}
        expiresAt={user.medical.expiresAt}
        isSaving={medical.isPending}
        error={medical.isError ? describeMutationError(medical.error) : null}
        onClose={() => setMedicalOpen(false)}
        onSave={saveMedical}
      />
    </>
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
            <MetricCard label="Sesiones hoy" value={String(scheduled.length)} hint="programadas" />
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
                      activityName={activityNames.get(session.activityId) ?? 'Actividad sin nombre'}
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

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Stack>
  );
}
