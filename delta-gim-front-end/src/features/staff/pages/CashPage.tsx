import { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { formatCalendarDate, formatCurrency, formatMonthPeriod } from '../../../lib/format';
import { useCash } from '../../cash/hooks';
import { CASH_PRESETS, CASH_PRESET_LABELS, cashRangeForPreset } from '../../cash/lib/range';
import type { CashConcept, CashPaymentEntry, CashPreset } from '../../cash/types';
import { QueryStateBoundary } from '../components/QueryStateBoundary';

const CONCEPT_LABELS: Record<CashConcept, string> = {
  cuota: 'Cuota',
  credits: 'Créditos',
};

interface CashPaymentRowProps {
  readonly payment: CashPaymentEntry;
}

/** One register line: who paid, what for, how much, which period and when. */
function CashPaymentRow({ payment }: CashPaymentRowProps) {
  const theme = useTheme();

  return (
    <Paper
      component="li"
      elevation={0}
      sx={{
        p: 1.5,
        borderRadius: 2,
        border: 1,
        borderColor: 'divider',
        bgcolor: theme.tokens.color.surfaceContainerLow,
      }}
    >
      <Stack
        direction="row"
        spacing={1}
        sx={{ alignItems: 'baseline', justifyContent: 'space-between' }}
      >
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700, minWidth: 0 }} noWrap>
            {payment.userName}
          </Typography>
          <Chip
            size="small"
            variant="outlined"
            label={CONCEPT_LABELS[payment.concept] ?? CONCEPT_LABELS.cuota}
            sx={{ height: 22, flexShrink: 0 }}
          />
        </Stack>
        <Typography
          variant="subtitle2"
          sx={{ fontWeight: 700, color: 'primary.main', whiteSpace: 'nowrap' }}
        >
          {formatCurrency(payment.amount)}
        </Typography>
      </Stack>
      <Stack
        direction="row"
        spacing={1}
        sx={{ alignItems: 'baseline', justifyContent: 'space-between', mt: 0.25 }}
      >
        <Typography variant="caption" color="text.secondary">
          Periodo {formatMonthPeriod(payment.period)}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {formatCalendarDate(payment.paidAt)}
        </Typography>
      </Stack>
    </Paper>
  );
}

/**
 * Admin cash register. The operator picks a window, reads the money collected
 * and audits the individual fee payments behind the total.
 */
export function CashPage() {
  const theme = useTheme();
  const { color } = theme.tokens;
  const [preset, setPreset] = useState<CashPreset>('today');

  // Freeze the window per preset so the query key stays stable across renders.
  const range = useMemo(() => cashRangeForPreset(preset), [preset]);
  const cashQuery = useCash(range);

  const payments = cashQuery.data?.payments ?? [];
  const totals = cashQuery.data?.totals ?? { count: 0, amount: 0 };
  const byConcept = cashQuery.data?.byConcept;

  return (
    <Stack spacing={2}>
      <Box>
        <Chip
          size="small"
          icon={<MaterialSymbol name="lock" size={16} />}
          label="Solo administración"
          sx={{
            mb: 1,
            fontWeight: 600,
            color: color.primaryContainer,
            bgcolor: alpha(color.primaryContainer, 0.12),
            '& .MuiChip-icon': { color: 'inherit' },
          }}
        />
        <Typography variant="h4" component="h1">
          Caja
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Cobros de cuota y créditos en el período seleccionado.
        </Typography>
      </Box>

      <Card sx={{ p: 2 }}>
        <ToggleButtonGroup
          exclusive
          size="small"
          value={preset}
          onChange={(_event, value: CashPreset | null) => {
            if (value !== null) setPreset(value);
          }}
          aria-label="Período de la caja"
          sx={{
            flexWrap: 'wrap',
            gap: 1,
            '& .MuiToggleButtonGroup-grouped': {
              border: 1,
              borderColor: 'divider',
              borderRadius: 999,
              minHeight: 44,
              px: 2,
              textTransform: 'none',
            },
            '& .MuiToggleButtonGroup-grouped:not(:first-of-type)': { ml: 0 },
            '& .MuiToggleButtonGroup-grouped.Mui-selected': {
              borderColor: 'primary.main',
              color: 'primary.main',
              bgcolor: alpha(color.primaryContainer, 0.16),
            },
          }}
        >
          {CASH_PRESETS.map((candidate) => (
            <ToggleButton key={candidate} value={candidate}>
              {CASH_PRESET_LABELS[candidate]}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1.5 }}>
          Mostrando {CASH_PRESET_LABELS[preset].toLowerCase()}
        </Typography>
      </Card>

      <QueryStateBoundary
        isLoading={cashQuery.isLoading}
        error={cashQuery.error}
        onRetry={() => void cashQuery.refetch()}
      >
        <Stack spacing={2}>
          <Card
            component="section"
            aria-label="Totales de caja"
            sx={{
              p: { xs: 2, sm: 2.5 },
              display: 'grid',
              gap: 2,
              gridTemplateColumns: 'minmax(0, 1fr) auto',
              alignItems: 'center',
              background: `linear-gradient(140deg, ${alpha(
                color.primaryContainer,
                0.16,
              )}, ${color.surfaceContainerLow} 70%)`,
              borderColor: alpha(color.primaryContainer, 0.4),
            }}
          >
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="overline" color="text.secondary" component="p">
                Total cobrado
              </Typography>
              <Typography
                variant="h3"
                component="p"
                sx={{
                  lineHeight: 1.1,
                  fontVariantNumeric: 'tabular-nums',
                  color: color.primaryContainer,
                }}
              >
                {formatCurrency(totals.amount)}
              </Typography>
            </Box>
            <Box sx={{ textAlign: 'right' }}>
              <Typography
                variant="h4"
                component="p"
                sx={{ lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}
              >
                {totals.count}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {totals.count === 1 ? 'pago' : 'pagos'}
              </Typography>
            </Box>
          </Card>

          {byConcept ? (
            <Card
              component="section"
              aria-label="Desglose por concepto"
              sx={{
                p: 2,
                display: 'grid',
                gap: 2,
                gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
              }}
            >
              {(['cuota', 'credits'] as const).map((concept) => {
                const bucket = byConcept[concept] ?? { count: 0, amount: 0 };
                return (
                  <Box key={concept} sx={{ minWidth: 0 }}>
                    <Typography variant="overline" color="text.secondary" component="p">
                      {CONCEPT_LABELS[concept]}
                    </Typography>
                    <Typography
                      variant="h5"
                      component="p"
                      sx={{ fontVariantNumeric: 'tabular-nums' }}
                    >
                      {formatCurrency(bucket.amount)}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {bucket.count === 1 ? '1 cobro' : `${bucket.count} cobros`}
                    </Typography>
                  </Box>
                );
              })}
            </Card>
          ) : null}

          {payments.length === 0 ? (
            <Alert severity="info">No hay pagos registrados en este período.</Alert>
          ) : (
            <Stack component="ul" spacing={1} sx={{ listStyle: 'none', m: 0, p: 0 }}>
              {payments.map((payment) => (
                <CashPaymentRow key={payment.id} payment={payment} />
              ))}
            </Stack>
          )}
        </Stack>
      </QueryStateBoundary>
    </Stack>
  );
}
