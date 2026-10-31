import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { formatDayAriaLabel, formatDayChip } from '../lib/dates';

export interface DayCarouselProps {
  readonly days: readonly string[];
  readonly selectedDay: string;
  /** Today's date key, highlighted so the current day is never ambiguous. */
  readonly today: string;
  /**
   * Whether the range can move to the previous week. The member agenda starts
   * at today and disables it so past days are never reachable.
   */
  readonly canGoPrevious?: boolean;
  readonly onSelectDay: (day: string) => void;
  readonly onPreviousWeek: () => void;
  readonly onNextWeek: () => void;
}

/** Week switcher and day chips for the visible seven-day range. */
export function DayCarousel({
  days,
  selectedDay,
  today,
  canGoPrevious = true,
  onSelectDay,
  onPreviousWeek,
  onNextWeek,
}: DayCarouselProps) {
  return (
    <Box>
      <Stack direction="row" sx={{ mb: 1, alignItems: 'center', justifyContent: 'space-between' }}>
        <IconButton
          aria-label="Semana anterior"
          onClick={onPreviousWeek}
          disabled={!canGoPrevious}
          sx={{ flexShrink: 0 }}
        >
          <MaterialSymbol name="chevron_left" />
        </IconButton>
        <Typography variant="overline" color="text.secondary">
          Selecciona un día
        </Typography>
        <IconButton aria-label="Semana siguiente" onClick={onNextWeek} sx={{ flexShrink: 0 }}>
          <MaterialSymbol name="chevron_right" />
        </IconButton>
      </Stack>

      <Stack direction="row" spacing={1} sx={{ overflowX: 'auto', pb: 1, scrollbarWidth: 'thin' }}>
        {days.map((day) => {
          const { weekday, day: dayNumber } = formatDayChip(day);
          const selected = day === selectedDay;
          const isToday = day === today;

          return (
            <Chip
              key={day}
              onClick={() => onSelectDay(day)}
              aria-label={formatDayAriaLabel(day)}
              aria-current={isToday ? 'date' : undefined}
              data-today={isToday ? 'true' : undefined}
              label={
                <Stack spacing={0.25} sx={{ alignItems: 'center' }}>
                  <Typography
                    variant="caption"
                    sx={{
                      lineHeight: 1,
                      color: isToday ? (selected ? 'inherit' : 'primary.main') : 'inherit',
                      fontWeight: isToday ? 700 : 400,
                    }}
                  >
                    {isToday ? 'Hoy' : weekday}
                  </Typography>
                  <Typography variant="subtitle2" sx={{ lineHeight: 1 }}>
                    {dayNumber}
                  </Typography>
                </Stack>
              }
              sx={{
                minWidth: 56,
                height: 64,
                borderRadius: 3,
                border: 1,
                borderColor: isToday ? 'primary.main' : selected ? 'primary.main' : 'divider',
                borderStyle: isToday && !selected ? 'dashed' : 'solid',
                bgcolor: selected ? 'primary.main' : 'transparent',
                color: selected ? 'primary.contrastText' : 'text.primary',
                '& .MuiChip-label': { px: 1 },
              }}
            />
          );
        })}
      </Stack>
    </Box>
  );
}
