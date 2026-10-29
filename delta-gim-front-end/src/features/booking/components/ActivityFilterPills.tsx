import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import type { ActivityCategory } from '../../activities/types';

export type ActivityFilter = ActivityCategory | 'all';

export interface ActivityFilterOption {
  readonly value: ActivityFilter;
  readonly label: string;
  readonly count: number;
}

export interface ActivityFilterPillsProps {
  readonly options: readonly ActivityFilterOption[];
  readonly value: ActivityFilter;
  readonly onChange: (value: ActivityFilter) => void;
}

/** Client-side activity-category filter; counts come from the loaded week. */
export function ActivityFilterPills({ options, value, onChange }: ActivityFilterPillsProps) {
  return (
    <Stack direction="row" spacing={1} sx={{ overflowX: 'auto', pb: 0.5 }}>
      {options.map((option) => {
        const selected = option.value === value;

        return (
          <Chip
            key={option.value}
            label={`${option.label} (${option.count})`}
            onClick={() => onChange(option.value)}
            sx={{
              // Full-size tap target, and the row scrolls instead of squeezing.
              height: 44,
              flexShrink: 0,
              border: 1,
              borderColor: selected ? 'primary.main' : 'divider',
              bgcolor: selected ? 'primary.main' : 'transparent',
              color: selected ? 'primary.contrastText' : 'text.primary',
            }}
          />
        );
      })}
    </Stack>
  );
}
