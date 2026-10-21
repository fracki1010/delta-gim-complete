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
  readonly onSelectDay: (day: string) => void;
  readonly onPreviousWeek: () => void;
  readonly onNextWeek: () => void;
}

/** Week switcher and Monday-to-Sunday day chips. */
export function DayCarousel({
  days,
  selectedDay,
  onSelectDay,
  onPreviousWeek,
  onNextWeek,
}: DayCarouselProps) {
  return (
    <Box>
      <Stack
        direction="row"
        sx={{ mb: 1, alignItems: 'center', justifyContent: 'space-between' }}
      >
        <IconButton aria-label="Previous week" size="small" onClick={onPreviousWeek}>
          <MaterialSymbol name="chevron_left" />
        </IconButton>
        <Typography variant="overline" color="text.secondary">
          Select a day
        </Typography>
        <IconButton aria-label="Next week" size="small" onClick={onNextWeek}>
          <MaterialSymbol name="chevron_right" />
        </IconButton>
      </Stack>

      <Stack
        direction="row"
        spacing={1}
        sx={{ overflowX: 'auto', pb: 1, scrollbarWidth: 'thin' }}
      >
        {days.map((day) => {
          const { weekday, day: dayNumber } = formatDayChip(day);
          const selected = day === selectedDay;

          return (
            <Chip
              key={day}
              onClick={() => onSelectDay(day)}
              aria-label={formatDayAriaLabel(day)}
              label={
                <Stack spacing={0.25} sx={{ alignItems: 'center' }}>
                  <Typography variant="caption" sx={{ lineHeight: 1 }}>
                    {weekday}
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
                borderColor: selected ? 'primary.main' : 'divider',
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
