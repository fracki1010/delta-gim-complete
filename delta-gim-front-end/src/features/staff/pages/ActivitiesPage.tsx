import { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import InputAdornment from '@mui/material/InputAdornment';
import LinearProgress from '@mui/material/LinearProgress';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { Link } from 'react-router';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { Toast, type ToastMessage } from '../../../components/ui/Toast';
import { ACTIVITY_CATEGORY_ICONS, ACTIVITY_CATEGORY_LABELS } from '../../activities/appearance';
import {
  useActivities,
  useCreateActivity,
  useDeactivateActivity,
  useUpdateActivity,
} from '../../activities/hooks';
import type { Activity, ActivityCategory } from '../../activities/types';
import { CREDIT_KINDS, type CreditKind } from '../../passes/types';
import { CREDIT_KIND_LABELS } from '../../passes/lib/format';
import {
  ACTIVITY_CATEGORIES,
  EMPTY_ACTIVITY_FORM,
  toActivityFormValues,
  toActivityInput,
  validateActivityForm,
  type ActivityFormErrors,
  type ActivityFormValues,
} from '../../activities/validation';
import { useAgenda } from '../../sessions/hooks';
import type { Session } from '../../sessions/types';
import { ColorSwatchPicker } from '../components/ColorSwatchPicker';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FormDialog } from '../components/FormDialog';
import { IconPicker } from '../components/IconPicker';
import { QueryStateBoundary } from '../components/QueryStateBoundary';
import { StatusChip } from '../components/StatusChip';
import { agendaRange, todayKey } from '../lib/agenda';

type CategoryFilter = 'all' | ActivityCategory;

interface WeekStats {
  sessions: number;
  booked: number;
  capacity: number;
}

/** Case- and accent-insensitive match key for the catalog search. */
function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** Aggregate the week's sessions per activity so each card can show its own load. */
function collectWeekStats(sessions: readonly Session[]): Map<string, WeekStats> {
  const stats = new Map<string, WeekStats>();

  for (const session of sessions) {
    const current = stats.get(session.activityId) ?? { sessions: 0, booked: 0, capacity: 0 };
    current.sessions += 1;
    current.booked += session.bookedCount;
    current.capacity += session.capacity;
    stats.set(session.activityId, current);
  }

  return stats;
}

/** Occupancy ratio, or `null` when there is nothing to divide by. */
function occupancyOf(booked: number, capacity: number): number | null {
  return capacity > 0 ? booked / capacity : null;
}

function formatPercent(rate: number | null): string {
  return rate === null ? '—' : `${Math.round(rate * 100)}%`;
}

function sessionsLabel(count: number): string {
  if (count === 0) {
    return 'Sin sesiones esta semana';
  }
  return count === 1 ? '1 sesión esta semana' : `${count} sesiones esta semana`;
}

/** Explicit activity cost; `null` means the tenant default applies. */
function creditCostLabel(cost: number): string {
  return cost === 1 ? '1 crédito por clase' : `${cost} créditos por clase`;
}

interface MetricCardProps {
  readonly label: string;
  readonly value: string;
  readonly hint?: string;
}

function MetricCard({ label, value, hint }: MetricCardProps) {
  return (
    <Card role="group" aria-label={label} sx={{ height: '100%' }}>
      <CardContent
        sx={{
          p: { xs: 1.5, sm: 2 },
          '&:last-child': { pb: { xs: 1.5, sm: 2 } },
        }}
      >
        <Typography
          variant="overline"
          color="text.secondary"
          sx={{ display: 'block', lineHeight: 1.4, letterSpacing: '0.06em' }}
        >
          {label}
        </Typography>
        <Typography variant="h5" component="p" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
          {value}
        </Typography>
        {hint ? (
          <Typography variant="caption" color="text.secondary">
            {hint}
          </Typography>
        ) : null}
      </CardContent>
    </Card>
  );
}

interface CategoryPillProps {
  readonly label: string;
  readonly active: boolean;
  readonly onClick: () => void;
}

function CategoryPill({ label, active, onClick }: CategoryPillProps) {
  return (
    <Button
      size="small"
      onClick={onClick}
      aria-pressed={active}
      variant={active ? 'contained' : 'outlined'}
      sx={{ borderRadius: 999, flexShrink: 0, px: 2, whiteSpace: 'nowrap' }}
    >
      {label}
    </Button>
  );
}

interface ActivityCardProps {
  readonly activity: Activity;
  readonly week: WeekStats | undefined;
  readonly busy: boolean;
  readonly onEdit: (activity: Activity) => void;
  readonly onDeactivate: (activity: Activity) => void;
  readonly onReactivate: (activity: Activity) => void;
}

function ActivityCard({
  activity,
  week,
  busy,
  onEdit,
  onDeactivate,
  onReactivate,
}: ActivityCardProps) {
  const theme = useTheme();
  const { color } = theme.tokens;
  const inactive = !activity.isActive;
  const accent = activity.color ?? color.primaryContainer;
  const occupancy = week ? occupancyOf(week.booked, week.capacity) : null;
  const progress = occupancy === null ? 0 : Math.round(occupancy * 100);
  const place = [activity.location, activity.zone].filter(Boolean).join(' · ');

  return (
    <Card
      component="article"
      aria-label={activity.name}
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        borderStyle: inactive ? 'dashed' : 'solid',
        bgcolor: inactive ? color.surfaceContainerLow : undefined,
        opacity: inactive ? 0.78 : 1,
      }}
    >
      <CardContent
        sx={{ display: 'flex', flexDirection: 'column', gap: 2, flexGrow: 1, minWidth: 0 }}
      >
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'flex-start', minWidth: 0 }}>
          <Box
            aria-hidden
            sx={{
              width: 48,
              height: 48,
              borderRadius: 2,
              flexShrink: 0,
              display: 'grid',
              placeItems: 'center',
              color: accent,
              bgcolor: alpha(accent, 0.16),
              border: `1px solid ${alpha(accent, 0.4)}`,
            }}
          >
            <MaterialSymbol
              name={activity.icon ?? ACTIVITY_CATEGORY_ICONS[activity.category]}
              size={26}
            />
          </Box>
          <Box sx={{ minWidth: 0, flexGrow: 1 }}>
            <Stack
              direction="row"
              spacing={1}
              sx={{ alignItems: 'center', justifyContent: 'space-between', minWidth: 0 }}
            >
              <Typography
                variant="subtitle1"
                component="h2"
                sx={{
                  fontWeight: 700,
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  textDecoration: inactive ? 'line-through' : 'none',
                }}
              >
                {activity.name}
              </Typography>
              <StatusChip
                label={inactive ? 'Inactiva' : 'Activa'}
                tone={inactive ? 'default' : 'success'}
              />
            </Stack>
            <Stack
              direction="row"
              spacing={0.5}
              sx={{ alignItems: 'center', color: 'text.secondary', minWidth: 0 }}
            >
              <Typography variant="caption">
                {ACTIVITY_CATEGORY_LABELS[activity.category]}
              </Typography>
              {place ? (
                <>
                  <Typography variant="caption" aria-hidden>
                    ·
                  </Typography>
                  <MaterialSymbol name="location_on" size={14} />
                  <Typography variant="caption" noWrap>
                    {place}
                  </Typography>
                </>
              ) : null}
              {activity.creditKind === 'personal' ? (
                <Chip
                  size="small"
                  variant="outlined"
                  label={CREDIT_KIND_LABELS.personal}
                  sx={{ height: 20, fontSize: 11, fontWeight: 700 }}
                />
              ) : null}
            </Stack>
          </Box>
        </Stack>

        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1.5 }}>
          <Box>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
              Duración
            </Typography>
            <Typography variant="body1" sx={{ fontWeight: 600 }}>
              {activity.durationMinutes} min
            </Typography>
          </Box>
          <Box>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
              Capacidad
            </Typography>
            <Typography variant="body1" sx={{ fontWeight: 600 }}>
              {activity.defaultCapacity} lugares
            </Typography>
          </Box>
        </Box>

        {activity.creditCost !== null ? (
          <Stack
            direction="row"
            spacing={0.75}
            sx={{ alignItems: 'center', color: 'text.secondary' }}
          >
            <MaterialSymbol name="confirmation_number" size={16} />
            <Typography variant="caption">{creditCostLabel(activity.creditCost)}</Typography>
          </Stack>
        ) : null}

        <Box>
          <Stack
            direction="row"
            sx={{ alignItems: 'baseline', justifyContent: 'space-between', mb: 0.5 }}
          >
            <Typography variant="caption" color="text.secondary">
              Ocupación semanal
            </Typography>
            <Typography variant="caption" sx={{ fontWeight: 600 }}>
              {formatPercent(occupancy)}
            </Typography>
          </Stack>
          <LinearProgress
            variant="determinate"
            value={progress}
            aria-label={`Ocupación de ${activity.name}`}
            sx={{
              height: 6,
              borderRadius: 999,
              bgcolor: color.surfaceContainerHigh,
              '& .MuiLinearProgress-bar': {
                borderRadius: 999,
                backgroundColor: occupancy === null ? color.surfaceContainerHighest : accent,
              },
            }}
          />
        </Box>

        <Box sx={{ mt: 'auto' }}>
          <Stack
            direction="row"
            spacing={0.75}
            sx={{ alignItems: 'center', color: 'text.secondary', mb: 1.5 }}
          >
            <MaterialSymbol name="event" size={16} />
            <Typography variant="caption">{sessionsLabel(week?.sessions ?? 0)}</Typography>
          </Stack>
          <Stack
            direction="row"
            spacing={1}
            sx={{
              flexWrap: 'wrap',
              gap: 1,
              pt: 1.5,
              borderTop: 1,
              borderColor: 'divider',
              alignItems: 'center',
            }}
          >
            <Button
              size="small"
              variant="outlined"
              component={Link}
              to="/staff/schedule"
              startIcon={<MaterialSymbol name="calendar_month" size={16} />}
            >
              Horarios
            </Button>
            <Button size="small" onClick={() => onEdit(activity)}>
              Editar
            </Button>
            {inactive ? (
              <Button
                size="small"
                variant="contained"
                disabled={busy}
                onClick={() => onReactivate(activity)}
              >
                Reactivar
              </Button>
            ) : (
              <Button
                size="small"
                color="error"
                disabled={busy}
                onClick={() => onDeactivate(activity)}
              >
                Desactivar
              </Button>
            )}
          </Stack>
        </Box>
      </CardContent>
    </Card>
  );
}

/** Admin activity catalog: card-based templates with weekly usage and management. */
export function ActivitiesPage() {
  const theme = useTheme();
  const { color } = theme.tokens;
  const [includeInactive, setIncludeInactive] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Activity | null>(null);
  const [formValues, setFormValues] = useState<ActivityFormValues>(EMPTY_ACTIVITY_FORM);
  const [formErrors, setFormErrors] = useState<ActivityFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingDeactivate, setPendingDeactivate] = useState<Activity | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const activitiesQuery = useActivities(includeInactive);
  const createMutation = useCreateActivity();
  const updateMutation = useUpdateActivity();
  const deactivateMutation = useDeactivateActivity();

  const range = useMemo(() => agendaRange('week', todayKey()), []);
  const sessionsQuery = useAgenda(range.from, range.to);
  const sessions = sessionsQuery.data ?? [];
  const weekStats = useMemo(() => collectWeekStats(sessions), [sessions]);

  const activities = activitiesQuery.data ?? [];

  const categoryCounts = useMemo(() => {
    const counts = Object.fromEntries(
      ACTIVITY_CATEGORIES.map((category) => [category, 0]),
    ) as Record<ActivityCategory, number>;
    for (const activity of activities) {
      counts[activity.category] += 1;
    }
    return counts;
  }, [activities]);

  const activeCount = activities.filter((activity) => activity.isActive).length;

  const totalCapacity = activities.reduce((sum, activity) => sum + activity.defaultCapacity, 0);

  const averageOccupancy = useMemo(() => {
    const catalogIds = new Set(activities.map((activity) => activity.id));
    let booked = 0;
    let capacity = 0;
    for (const session of sessions) {
      if (catalogIds.has(session.activityId)) {
        booked += session.bookedCount;
        capacity += session.capacity;
      }
    }
    return occupancyOf(booked, capacity);
  }, [activities, sessions]);

  const filteredActivities = useMemo(() => {
    const term = normalizeText(search.trim());
    return activities.filter((activity) => {
      if (categoryFilter !== 'all' && activity.category !== categoryFilter) {
        return false;
      }
      if (!term) {
        return true;
      }
      return [activity.name, activity.location ?? '', activity.zone ?? ''].some((value) =>
        normalizeText(value).includes(term),
      );
    });
  }, [activities, categoryFilter, search]);

  const hasFilters = search.trim().length > 0 || categoryFilter !== 'all';
  const emptyMessage = hasFilters
    ? 'No hay actividades que coincidan con la búsqueda o el filtro.'
    : includeInactive
      ? 'Aún no hay actividades.'
      : 'No hay actividades activas. Crea una para empezar.';

  const openCreate = () => {
    setEditing(null);
    setFormValues(EMPTY_ACTIVITY_FORM);
    setFormErrors({});
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (activity: Activity) => {
    setEditing(activity);
    setFormValues(toActivityFormValues(activity));
    setFormErrors({});
    setFormError(null);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setFormError(null);
  };

  const submitForm = async () => {
    const errors = validateActivityForm(formValues);
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setFormError(null);
    try {
      if (editing) {
        await updateMutation.mutateAsync({ id: editing.id, input: toActivityInput(formValues) });
      } else {
        await createMutation.mutateAsync(toActivityInput(formValues));
      }
      setFormOpen(false);
      setToast({
        message: editing ? 'Actividad actualizada.' : 'Actividad creada.',
        severity: 'success',
      });
    } catch (error) {
      // Keep the dialog open so the entered values survive the failure.
      setFormError(messageOf(error, 'No se pudo guardar la actividad.'));
    }
  };

  const confirmDeactivate = async () => {
    if (!pendingDeactivate) {
      return;
    }

    setConfirmError(null);
    try {
      await deactivateMutation.mutateAsync(pendingDeactivate.id);
      setPendingDeactivate(null);
      setToast({ message: 'Actividad desactivada.', severity: 'success' });
    } catch (error) {
      setConfirmError(messageOf(error, 'No se pudo desactivar la actividad.'));
    }
  };

  const reactivate = async (activity: Activity) => {
    try {
      await updateMutation.mutateAsync({ id: activity.id, input: { isActive: true } });
      setToast({ message: 'Actividad reactivada.', severity: 'success' });
    } catch (error) {
      setToast({
        message: messageOf(error, 'No se pudo reactivar la actividad.'),
        severity: 'error',
      });
    }
  };

  return (
    <Stack spacing={3}>
      <Box>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <Typography variant="h4" component="h1">
            Actividades
          </Typography>
          <Chip
            label="STAFF"
            size="small"
            variant="outlined"
            sx={{
              height: 24,
              fontFamily: theme.tokens.font.headline,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: '0.12em',
              color: color.primaryContainer,
              borderColor: alpha(color.primaryContainer, 0.45),
              bgcolor: alpha(color.primaryContainer, 0.1),
            }}
          />
          <Chip
            label={`${activeCount} activas`}
            size="small"
            variant="outlined"
            sx={{
              height: 24,
              fontWeight: 600,
              color: color.tertiaryContainer,
              borderColor: alpha(color.tertiaryContainer, 0.4),
              bgcolor: alpha(color.tertiaryContainer, 0.12),
            }}
          />
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Crea y mantén las plantillas desde las que reservan los socios.
        </Typography>
      </Box>

      <QueryStateBoundary
        isLoading={activitiesQuery.isLoading}
        error={activitiesQuery.error}
        onRetry={() => void activitiesQuery.refetch()}
      >
        <Stack spacing={3}>
          <Box
            sx={{
              display: 'grid',
              gap: 2,
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            }}
          >
            <MetricCard label="Total plantillas" value={String(activities.length)} />
            <MetricCard label="Capacidad total" value={String(totalCapacity)} />
            <MetricCard label="Ocupación media" value={formatPercent(averageOccupancy)} />
          </Box>

          <Card>
            <CardContent sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
                <TextField
                  size="small"
                  fullWidth
                  label="Buscar actividades"
                  placeholder="Nombre, ubicación o zona"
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
                <Button
                  variant="contained"
                  onClick={openCreate}
                  startIcon={<MaterialSymbol name="add" size={18} />}
                  sx={{ flexShrink: 0, minHeight: 44 }}
                >
                  Nueva actividad
                </Button>
              </Stack>

              <Box
                role="group"
                aria-label="Filtrar por categoría"
                sx={{
                  display: 'flex',
                  gap: 1,
                  overflowX: 'auto',
                  pb: 0.5,
                  scrollbarWidth: 'none',
                  '&::-webkit-scrollbar': { display: 'none' },
                }}
              >
                <CategoryPill
                  label={`Todas (${activities.length})`}
                  active={categoryFilter === 'all'}
                  onClick={() => setCategoryFilter('all')}
                />
                {ACTIVITY_CATEGORIES.map((category) => (
                  <CategoryPill
                    key={category}
                    label={`${ACTIVITY_CATEGORY_LABELS[category]} (${categoryCounts[category]})`}
                    active={categoryFilter === category}
                    onClick={() => setCategoryFilter(category)}
                  />
                ))}
              </Box>

              <FormControlLabel
                control={
                  <Switch
                    checked={includeInactive}
                    onChange={(event) => setIncludeInactive(event.target.checked)}
                  />
                }
                label="Mostrar inactivas"
                sx={{ m: 0, alignSelf: 'flex-start' }}
              />
            </CardContent>
          </Card>

          {filteredActivities.length === 0 ? (
            <Alert severity="info">{emptyMessage}</Alert>
          ) : (
            <Box
              sx={{
                display: 'grid',
                gap: 2,
                gridTemplateColumns: {
                  xs: '1fr',
                  md: 'repeat(2, minmax(0, 1fr))',
                  lg: 'repeat(3, minmax(0, 1fr))',
                },
                alignItems: 'stretch',
              }}
            >
              {filteredActivities.map((activity) => (
                <ActivityCard
                  key={activity.id}
                  activity={activity}
                  week={weekStats.get(activity.id)}
                  busy={updateMutation.isPending || deactivateMutation.isPending}
                  onEdit={openEdit}
                  onDeactivate={(target) => {
                    setConfirmError(null);
                    setPendingDeactivate(target);
                  }}
                  onReactivate={(target) => void reactivate(target)}
                />
              ))}
            </Box>
          )}
        </Stack>
      </QueryStateBoundary>

      <FormDialog
        open={formOpen}
        title={editing ? 'Editar actividad' : 'Nueva actividad'}
        submitLabel={editing ? 'Guardar cambios' : 'Crear actividad'}
        isSubmitting={createMutation.isPending || updateMutation.isPending}
        error={formError}
        onClose={closeForm}
        onSubmit={() => void submitForm()}
      >
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField
            label="Nombre"
            value={formValues.name}
            onChange={(event) =>
              setFormValues((current) => ({ ...current, name: event.target.value }))
            }
            error={Boolean(formErrors.name)}
            helperText={formErrors.name}
            fullWidth
          />
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
            <TextField
              select
              label="Categoría"
              value={formValues.category}
              onChange={(event) =>
                setFormValues((current) => ({
                  ...current,
                  category: event.target.value as ActivityCategory,
                }))
              }
              error={Boolean(formErrors.category)}
              helperText={formErrors.category}
              fullWidth
            >
              {ACTIVITY_CATEGORIES.map((category) => (
                <MenuItem key={category} value={category}>
                  {ACTIVITY_CATEGORY_LABELS[category]}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="Tipo de crédito"
              value={formValues.creditKind}
              onChange={(event) =>
                setFormValues((current) => ({
                  ...current,
                  creditKind: event.target.value as CreditKind,
                }))
              }
              error={Boolean(formErrors.creditKind)}
              helperText={formErrors.creditKind ?? 'Define qué familia de créditos consume.'}
              fullWidth
            >
              {CREDIT_KINDS.map((kind) => (
                <MenuItem key={kind} value={kind}>
                  {CREDIT_KIND_LABELS[kind]}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Duración (minutos)"
              type="number"
              value={formValues.durationMinutes}
              onChange={(event) =>
                setFormValues((current) => ({ ...current, durationMinutes: event.target.value }))
              }
              error={Boolean(formErrors.durationMinutes)}
              helperText={formErrors.durationMinutes}
              fullWidth
            />
            <TextField
              label="Capacidad"
              type="number"
              value={formValues.defaultCapacity}
              onChange={(event) =>
                setFormValues((current) => ({ ...current, defaultCapacity: event.target.value }))
              }
              error={Boolean(formErrors.defaultCapacity)}
              helperText={formErrors.defaultCapacity}
              fullWidth
            />
            <TextField
              label="Ubicación"
              value={formValues.location}
              onChange={(event) =>
                setFormValues((current) => ({ ...current, location: event.target.value }))
              }
              fullWidth
            />
            <TextField
              label="Zona"
              value={formValues.zone}
              onChange={(event) =>
                setFormValues((current) => ({ ...current, zone: event.target.value }))
              }
              fullWidth
            />
            <TextField
              label="Costo en créditos"
              type="number"
              value={formValues.creditCost}
              onChange={(event) =>
                setFormValues((current) => ({ ...current, creditCost: event.target.value }))
              }
              error={Boolean(formErrors.creditCost)}
              helperText={formErrors.creditCost ?? 'Vacío = hereda el general.'}
              slotProps={{ htmlInput: { min: 1, max: 50, step: 1 } }}
              fullWidth
            />
          </Box>
          <ColorSwatchPicker
            value={formValues.color}
            onChange={(color) => setFormValues((current) => ({ ...current, color }))}
            error={formErrors.color}
          />
          <IconPicker
            value={formValues.icon}
            onChange={(icon) => setFormValues((current) => ({ ...current, icon }))}
          />
        </Stack>
      </FormDialog>

      <ConfirmDialog
        open={pendingDeactivate !== null}
        title="¿Desactivar actividad?"
        description={
          pendingDeactivate
            ? `"${pendingDeactivate.name}" seguirá disponible para las sesiones existentes, pero dejará de aparecer en el catálogo para socios.`
            : ''
        }
        confirmLabel="Desactivar"
        isSubmitting={deactivateMutation.isPending}
        error={confirmError}
        onConfirm={() => void confirmDeactivate()}
        onClose={() => setPendingDeactivate(null)}
      />

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Stack>
  );
}
