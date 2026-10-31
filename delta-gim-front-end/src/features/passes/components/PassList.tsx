import Alert from '@mui/material/Alert';
import Chip from '@mui/material/Chip';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import {
  CREDIT_KIND_LABELS,
  PASS_STATUS_LABELS,
  PASS_TYPE_LABELS,
  formatPassBalance,
  formatPassInstant,
  passStatus,
  type PassStatus,
} from '../lib/format';
import type { Pass } from '../types';

const STATUS_TONE: Record<PassStatus, 'success' | 'default' | 'warning'> = {
  active: 'success',
  expired: 'default',
  exhausted: 'warning',
};

export interface PassListProps {
  readonly passes: readonly Pass[];
  readonly emptyMessage?: string;
}

/** Compact pass rows shared by the member dialog and the staff console. */
export function PassList({
  passes,
  emptyMessage = 'Aún no hay pases registrados.',
}: PassListProps) {
  const theme = useTheme();

  if (passes.length === 0) {
    return <Alert severity="info">{emptyMessage}</Alert>;
  }

  return (
    <Stack spacing={1} component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
      {passes.map((pass) => {
        const status = passStatus(pass);
        return (
          <Paper
            key={pass.id}
            component="li"
            elevation={0}
            sx={{
              p: 1.5,
              borderRadius: 2,
              bgcolor: theme.tokens.color.surfaceContainerLow,
              border: 1,
              borderColor: 'divider',
            }}
          >
            <Stack
              direction="row"
              spacing={1}
              sx={{ alignItems: 'center', justifyContent: 'space-between' }}
            >
              <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', minWidth: 0 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                  {PASS_TYPE_LABELS[pass.type]}
                </Typography>
                <Chip
                  size="small"
                  variant="outlined"
                  label={CREDIT_KIND_LABELS[pass.creditKind]}
                  sx={{ height: 20, fontSize: 11, fontWeight: 700 }}
                />
              </Stack>
              <Chip
                size="small"
                variant="outlined"
                color={STATUS_TONE[status]}
                label={PASS_STATUS_LABELS[status]}
              />
            </Stack>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {formatPassBalance(pass)} · Vence {formatPassInstant(pass.expiresAt)}
            </Typography>
          </Paper>
        );
      })}
    </Stack>
  );
}
