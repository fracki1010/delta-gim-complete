import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { ACTIVITY_CATEGORY_LABELS, CATEGORY_COLORS } from '../../activities/appearance';
import type { ActivityCategory } from '../../activities/types';
import { ACTIVITY_CATEGORIES } from '../../activities/validation';
import { formatDayChip } from '../../booking/lib/dates';

export type ActivityFilter = 'all' | ActivityCategory;

interface ScheduleFiltersProps {
  readonly days: readonly string[];
  /** `week` or a `YYYY-MM-DD` key. */
  readonly activeDay: string;
  readonly dayCounts: Readonly<Record<string, number>>;
  readonly totalCount: number;
  readonly activityFilter: ActivityFilter;
  readonly activityCounts: Readonly<Record<ActivityCategory, number>>;
  readonly onSelectDay: (day: string) => void;
  readonly onSelectActivity: (filter: ActivityFilter) => void;
}

/** Short weekday labels arrive lowercase (`lun`); the rail reads them as `Lun`. */
function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** Removes the browser scrollbar while keeping the rail scrollable on touch. */
const hiddenScrollbar = {
  scrollbarWidth: 'none',
  '&::-webkit-scrollbar': { display: 'none' },
} as const;

interface DayPillProps {
  readonly ariaLabel: string;
  readonly overline: string;
  readonly value: string;
  readonly badge: string;
  readonly badgeMuted: boolean;
  readonly testId: string;
  readonly selected: boolean;
  readonly onSelect: () => void;
}

/**
 * One tap target on the day rail: weekday (or "Semana"), a hero number and a
 * session-count badge. Selected picks the single orange accent of the week.
 */
function DayPill({
  ariaLabel,
  overline,
  value,
  badge,
  badgeMuted,
  testId,
  selected,
  onSelect,
}: DayPillProps) {
  const theme = useTheme();
  const { color } = theme.tokens;

  return (
    <Box
      component="button"
      type="button"
      aria-label={ariaLabel}
      aria-pressed={selected}
      onClick={onSelect}
      sx={{
        appearance: 'none',
        font: 'inherit',
        cursor: 'pointer',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 0.25,
        flexShrink: 0,
        minWidth: 68,
        minHeight: 76,
        px: 1,
        py: 0.75,
        borderRadius: '18px',
        border: '1px solid',
        borderColor: selected ? 'transparent' : color.outlineVariant,
        bgcolor: selected ? color.primaryContainer : alpha(color.surfaceContainerLow, 0.7),
        color: selected ? color.onPrimary : color.onSurface,
        boxShadow: selected ? `0 8px 20px ${alpha(color.primaryContainer, 0.28)}` : 'none',
        transform: selected ? 'translateY(-1px)' : 'none',
        transition:
          'background-color 150ms ease, border-color 150ms ease, box-shadow 150ms ease, transform 150ms ease',
        '&:hover': {
          borderColor: selected ? 'transparent' : alpha(color.primaryContainer, 0.5),
        },
        '&:focus-visible': {
          outline: `2px solid ${color.primaryContainer}`,
          outlineOffset: 2,
        },
        '@media (prefers-reduced-motion: reduce)': { transition: 'none', transform: 'none' },
      }}
    >
      <Box
        component="span"
        sx={{
          fontSize: 11,
          fontWeight: 700,
          lineHeight: 1,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          color: selected ? color.onPrimary : 'text.secondary',
        }}
      >
        {overline}
      </Box>
      <Box
        component="span"
        sx={{
          fontFamily: theme.tokens.font.headline,
          fontSize: 24,
          fontWeight: 700,
          lineHeight: 1,
        }}
      >
        {value}
      </Box>
      <Box
        component="span"
        aria-hidden
        data-testid={testId}
        sx={{
          fontSize: 11,
          fontWeight: 600,
          lineHeight: 1,
          color: selected
            ? alpha(color.onPrimary, 0.82)
            : badgeMuted
              ? 'text.disabled'
              : 'text.secondary',
        }}
      >
        {badge}
      </Box>
    </Box>
  );
}

interface ActivityChipProps {
  readonly label: string;
  readonly count: number;
  readonly accent: string;
  readonly testId: string;
  readonly selected: boolean;
  readonly onSelect: () => void;
}

/** Category chip: colored dot, label and count, tinted by its own family color. */
function ActivityChip({ label, count, accent, testId, selected, onSelect }: ActivityChipProps) {
  const theme = useTheme();
  const { color } = theme.tokens;

  return (
    <Box
      component="button"
      type="button"
      aria-label={label}
      aria-pressed={selected}
      onClick={onSelect}
      sx={{
        appearance: 'none',
        font: 'inherit',
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.75,
        flexShrink: 0,
        minHeight: 44,
        px: 1.5,
        py: 0.75,
        borderRadius: 999,
        border: '1px solid',
        borderColor: selected ? alpha(accent, 0.6) : color.outlineVariant,
        bgcolor: selected ? alpha(accent, 0.16) : alpha(color.surfaceContainerLow, 0.7),
        color: selected ? accent : color.onSurface,
        transition: 'background-color 150ms ease, border-color 150ms ease, color 150ms ease',
        '&:hover': { borderColor: alpha(accent, 0.6) },
        '&:focus-visible': { outline: `2px solid ${accent}`, outlineOffset: 2 },
        '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
      }}
    >
      <Box
        aria-hidden
        sx={{ width: 8, height: 8, borderRadius: '50%', flexShrink: 0, bgcolor: accent }}
      />
      <Box component="span" sx={{ fontSize: 13, fontWeight: 600, lineHeight: 1 }}>
        {label}
      </Box>
      <Box
        component="span"
        aria-hidden
        data-testid={testId}
        sx={{
          fontSize: 12,
          fontWeight: 700,
          lineHeight: 1,
          color: selected ? accent : count === 0 ? 'text.disabled' : 'text.secondary',
        }}
      >
        {count}
      </Box>
    </Box>
  );
}

/**
 * Week filters: a day rail and an activity chip row. Both scroll on phones and
 * wrap on wider screens, keeping every target comfortable for a thumb.
 */
export function ScheduleFilters({
  days,
  activeDay,
  dayCounts,
  totalCount,
  activityFilter,
  activityCounts,
  onSelectDay,
  onSelectActivity,
}: ScheduleFiltersProps) {
  const theme = useTheme();
  const { color } = theme.tokens;
  const railSx = {
    display: 'flex',
    gap: 0.75,
    overflowX: { xs: 'auto', sm: 'visible' },
    flexWrap: { xs: 'nowrap', sm: 'wrap' },
    rowGap: 1,
    // Breathing room so focus rings are not clipped by the scrolling edge.
    px: { xs: 0.25, sm: 0 },
    pt: { xs: 0.25, sm: 0 },
    pb: { xs: 0.5, sm: 0 },
    ...hiddenScrollbar,
  } as const;

  return (
    <Card>
      <CardContent
        sx={{
          p: { xs: 1.5, sm: 2 },
          '&:last-child': { pb: { xs: 1.5, sm: 2 } },
        }}
      >
        <Stack spacing={1.5}>
          <Box role="group" aria-label="Día de la semana" sx={railSx}>
            <DayPill
              ariaLabel="Semana"
              overline="Semana"
              value={String(totalCount)}
              badge="sesiones"
              badgeMuted={totalCount === 0}
              testId="day-count-week"
              selected={activeDay === 'week'}
              onSelect={() => onSelectDay('week')}
            />
            {days.map((dayKey) => {
              const { weekday, day } = formatDayChip(dayKey);
              const count = dayCounts[dayKey] ?? 0;
              return (
                <DayPill
                  key={dayKey}
                  ariaLabel={`${capitalize(weekday)} ${day}`}
                  overline={capitalize(weekday)}
                  value={day}
                  badge={String(count)}
                  badgeMuted={count === 0}
                  testId={`day-count-${dayKey}`}
                  selected={activeDay === dayKey}
                  onSelect={() => onSelectDay(dayKey)}
                />
              );
            })}
          </Box>

          <Stack spacing={0.75}>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ letterSpacing: '0.06em', textTransform: 'uppercase' }}
            >
              Actividad
            </Typography>
            <Box role="group" aria-label="Filtrar por actividad" sx={railSx}>
              <ActivityChip
                label="Todas"
                count={totalCount}
                accent={color.primaryContainer}
                testId="activity-count-all"
                selected={activityFilter === 'all'}
                onSelect={() => onSelectActivity('all')}
              />
              {ACTIVITY_CATEGORIES.map((category) => (
                <ActivityChip
                  key={category}
                  label={ACTIVITY_CATEGORY_LABELS[category]}
                  count={activityCounts[category] ?? 0}
                  accent={CATEGORY_COLORS[category]}
                  testId={`activity-count-${category}`}
                  selected={activityFilter === category}
                  onSelect={() => onSelectActivity(category)}
                />
              ))}
            </Box>
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}
