import { useState } from 'react';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { useMyPasses } from '../hooks';
import { formatCredits, formatPassInstant } from '../lib/format';
import { PassesDialog } from './PassesDialog';

/**
 * Greeting-card pill with the member's usable credit balance. It is the entry
 * point to the pass history, so a zero balance stays visible and actionable
 * instead of hiding the feature.
 */
export function PassesPill() {
  const [open, setOpen] = useState(false);
  const query = useMyPasses();
  const summary = query.data?.summary;
  const credits = summary?.availableCredits ?? 0;

  const label = query.isPending
    ? 'Cargando pases…'
    : query.isError
      ? 'Pases no disponibles'
      : credits > 0
        ? formatCredits(credits)
        : 'Sin créditos';

  const hint =
    query.isPending || query.isError
      ? null
      : credits > 0 && summary?.nextExpiresAt
        ? `Vence ${formatPassInstant(summary.nextExpiresAt)}`
        : 'Pide un pase en recepción.';

  return (
    <>
      <Stack
        direction="row"
        spacing={1}
        sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5 }}
      >
        <Button
          data-testid="passes-pill"
          size="small"
          variant={credits > 0 ? 'outlined' : 'text'}
          color={credits > 0 ? 'primary' : 'inherit'}
          startIcon={<MaterialSymbol name="confirmation_number" size={18} />}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          {label}
        </Button>
        {hint ? (
          <Typography variant="caption" color="text.secondary">
            {hint}
          </Typography>
        ) : null}
      </Stack>
      <PassesDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}
