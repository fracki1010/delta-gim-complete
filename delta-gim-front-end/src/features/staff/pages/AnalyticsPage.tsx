import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useAnalyticsOverview } from '../../analytics/hooks';
import { formatCurrency } from '../../../lib/format';
import type { AnalyticsPreset, TopActivityMetric } from '../../analytics/types';
import { DataTable, type DataTableColumn } from '../components/DataTable';
import { QueryStateBoundary } from '../components/QueryStateBoundary';

const DAY_MS = 86_400_000;

const PRESETS: readonly { readonly value: AnalyticsPreset; readonly label: string }[] = [
  { value: 'last7', label: 'Últimos 7 días' },
  { value: 'last30', label: 'Últimos 30 días' },
  { value: 'month', label: 'Este mes' },
];

/** Turn a preset into the concrete ISO window sent to the API. */
function buildRange(preset: AnalyticsPreset): { from: string; to: string } {
  const to = new Date();
  let from: Date;

  if (preset === 'last7') {
    from = new Date(to.getTime() - 7 * DAY_MS);
  } else if (preset === 'month') {
    from = new Date(to.getFullYear(), to.getMonth(), 1);
  } else {
    from = new Date(to.getTime() - 30 * DAY_MS);
  }

  return { from: from.toISOString(), to: to.toISOString() };
}

function formatPercent(rate: number): string {
  return `${Math.round(rate * 100)}%`;
}

function formatStartsAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('es-AR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

interface KpiCardProps {
  readonly label: string;
  readonly value: string;
  readonly hint?: string;
}

function KpiCard({ label, value, hint }: KpiCardProps) {
  return (
    <Card variant="outlined" sx={{ height: '100%' }}>
      <CardContent>
        <Typography variant="overline" color="text.secondary">
          {label}
        </Typography>
        <Typography variant="h4" component="p">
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

const TOP_ACTIVITY_COLUMNS: readonly DataTableColumn<TopActivityMetric>[] = [
  {
    id: 'name',
    header: 'Actividad',
    render: (activity) => (
      <Typography variant="body2" sx={{ fontWeight: 600 }}>
        {activity.name}
      </Typography>
    ),
  },
  {
    id: 'bookings',
    header: 'Reservas',
    align: 'right',
    render: (activity) => activity.bookings,
  },
];

/** Admin analytics: KPIs, ranked activities and the next classes for a window. */
export function AnalyticsPage() {
  const [preset, setPreset] = useState<AnalyticsPreset>('last30');
  const [range, setRange] = useState(() => buildRange('last30'));
  const overviewQuery = useAnalyticsOverview(range.from, range.to);
  const overview = overviewQuery.data;

  const selectPreset = (next: AnalyticsPreset | null) => {
    if (!next) return;
    setPreset(next);
    setRange(buildRange(next));
  };

  return (
    <Stack spacing={3}>
      <Box
        sx={{
          display: 'flex',
          alignItems: { xs: 'flex-start', sm: 'center' },
          justifyContent: 'space-between',
          gap: 2,
          flexWrap: 'wrap',
        }}
      >
        <Box>
          <Typography variant="h4" component="h1">
            Analítica
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Métricas del gimnasio en el período seleccionado.
          </Typography>
        </Box>
        <ToggleButtonGroup
          exclusive
          size="small"
          value={preset}
          aria-label="Rango de fechas"
          onChange={(_event, next: AnalyticsPreset | null) => selectPreset(next)}
          sx={{ flexWrap: 'wrap', maxWidth: '100%' }}
        >
          {PRESETS.map((option) => (
            <ToggleButton key={option.value} value={option.value}>
              {option.label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Box>

      <QueryStateBoundary
        isLoading={overviewQuery.isLoading}
        error={overviewQuery.error}
        onRetry={() => void overviewQuery.refetch()}
      >
        {overview ? (
          <Box
            sx={{
              display: 'grid',
              gap: 3,
              // Desktop reads as a dashboard: metrics and rankings on the left,
              // the upcoming classes as the live side rail on the right.
              gridTemplateColumns: {
                xs: 'minmax(0, 1fr)',
                md: 'minmax(0, 2fr) minmax(0, 1fr)',
              },
              alignItems: 'start',
            }}
          >
            <Stack spacing={3} sx={{ minWidth: 0 }}>
              <Box
                sx={{
                  display: 'grid',
                  gap: 2,
                  gridTemplateColumns: {
                    xs: '1fr',
                    sm: 'repeat(2, minmax(0, 1fr))',
                    lg: 'repeat(3, minmax(0, 1fr))',
                  },
                }}
              >
                <KpiCard
                  label="Reservas"
                  value={String(overview.bookings.total)}
                  hint={`${overview.bookings.cancelled} canceladas`}
                />
                <KpiCard
                  label="Ocupación"
                  value={formatPercent(overview.capacity.occupancyRate)}
                  hint={`${overview.capacity.bookedSeats} de ${overview.capacity.totalSeats} lugares`}
                />
                <KpiCard
                  label="Asistencia"
                  value={formatPercent(overview.attendanceRate)}
                  hint={`${overview.bookings.attended} asistieron · ${overview.bookings.noShow} ausentes`}
                />
                <KpiCard
                  label="Socios activos"
                  value={String(overview.members.active)}
                  hint={`${overview.members.total} en total`}
                />
                <KpiCard
                  label="Créditos"
                  value={`${overview.credits.granted} / ${overview.credits.consumed}`}
                  hint="otorgados / consumidos"
                />
                <KpiCard
                  label="Nuevos socios"
                  value={String(overview.members.new)}
                  hint="en el período"
                />
                <KpiCard
                  label="Ventas del período"
                  value={formatCurrency(overview.revenue.salesAmount)}
                  hint={`${
                    overview.revenue.salesCount
                  } ${overview.revenue.salesCount === 1 ? 'venta' : 'ventas'}`}
                />
                <KpiCard
                  label="Ticket promedio"
                  value={formatCurrency(
                    overview.revenue.salesCount > 0
                      ? overview.revenue.salesAmount / overview.revenue.salesCount
                      : 0,
                  )}
                  hint="por venta"
                />
                <KpiCard
                  label="Ingresos netos"
                  value={formatCurrency(overview.revenue.net)}
                  hint="ventas + ingresos − egresos"
                />
              </Box>

              <Box>
                <Typography variant="h6" component="h2" sx={{ mb: 1 }}>
                  Top actividades
                </Typography>
                <DataTable
                  label="Top actividades"
                  columns={TOP_ACTIVITY_COLUMNS}
                  rows={overview.topActivities}
                  getRowKey={(activity) => activity.activityId}
                  emptyMessage="No hay reservas en este período."
                />
              </Box>
            </Stack>

            <Card variant="outlined" sx={{ minWidth: 0 }}>
              <CardContent>
                <Typography variant="h6" component="h2">
                  Próximas clases
                </Typography>
                {overview.upcoming.length === 0 ? (
                  <Alert severity="info" sx={{ mt: 2 }}>
                    No hay clases programadas próximamente.
                  </Alert>
                ) : (
                  <Stack spacing={2} sx={{ mt: 2 }}>
                    {overview.upcoming.map((session) => (
                      <Box key={session.sessionId}>
                        <Stack
                          direction="row"
                          spacing={1}
                          sx={{ justifyContent: 'space-between', alignItems: 'baseline' }}
                        >
                          <Typography variant="body2" sx={{ fontWeight: 600 }}>
                            {session.activityName}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {formatStartsAt(session.startsAt)}
                          </Typography>
                        </Stack>
                        <LinearProgress
                          variant="determinate"
                          value={Math.min(session.occupancyRate * 100, 100)}
                          aria-label={`Ocupación de ${session.activityName}`}
                          sx={{ mt: 1, height: 8, borderRadius: 1 }}
                        />
                        <Typography variant="caption" color="text.secondary">
                          {session.bookedCount} de {session.capacity} lugares reservados
                        </Typography>
                      </Box>
                    ))}
                  </Stack>
                )}
              </CardContent>
            </Card>
          </Box>
        ) : null}
      </QueryStateBoundary>
    </Stack>
  );
}
