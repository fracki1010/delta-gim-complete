import Chip from '@mui/material/Chip';

export type StatusTone = 'success' | 'warning' | 'error' | 'info' | 'default';

export interface StatusChipProps {
  readonly label: string;
  readonly tone?: StatusTone;
}

/** Compact status marker shared by staff tables. */
export function StatusChip({ label, tone = 'default' }: StatusChipProps) {
  return <Chip size="small" variant="outlined" label={label} color={tone} />;
}
