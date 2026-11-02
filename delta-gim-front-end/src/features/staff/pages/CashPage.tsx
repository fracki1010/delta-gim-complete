import { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { Toast, describeMutationError, type ToastMessage } from '../../../components/ui/Toast';
import { formatCalendarDate, formatCurrency, formatMonthPeriod } from '../../../lib/format';
import { useCash, useCreateCashMovement, useDeleteCashMovement } from '../../cash/hooks';
import { CASH_PRESETS, CASH_PRESET_LABELS, cashRangeForPreset } from '../../cash/lib/range';
import {
  CASH_MOVEMENT_KIND_LABELS,
  PAYMENT_METHOD_LABELS,
  paymentMethodLabel,
} from '../../cash/lib/payment-methods';
import {
  CASH_MOVEMENT_KINDS,
  PAYMENT_METHODS,
  type CashMovement,
  type CashMovementKind,
  type CashPreset,
  type CashSaleEntry,
} from '../../cash/types';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FormDialog } from '../components/FormDialog';
import { QueryStateBoundary } from '../components/QueryStateBoundary';

const MAX_CONCEPT = 60;
const MAX_NOTE = 200;

/** `YYYY-MM-DD` for a native date input, in the operator's local calendar. */
function todayInputValue(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** Turn a date input into the ISO instant the API requires. */
function movementInstant(date: string): string | undefined {
  if (date.trim().length === 0) {
    return undefined;
  }
  const parsed = new Date(`${date}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

interface StatTileProps {
  readonly label: string;
  readonly value: string;
  readonly hint?: string;
  readonly tone?: 'default' | 'positive' | 'negative' | 'accent';
}

/** One compact figure in the register summary. */
function StatTile({ label, value, hint, tone = 'default' }: StatTileProps) {
  const theme = useTheme();
  const { color } = theme.tokens;

  const valueColor =
    tone === 'positive'
      ? 'success.main'
      : tone === 'negative'
        ? 'error.main'
        : tone === 'accent'
          ? color.primaryContainer
          : 'text.primary';

  return (
    <Paper
      elevation={0}
      sx={{
        p: 1.5,
        borderRadius: 2,
        border: 1,
        borderColor: 'divider',
        bgcolor: color.surfaceContainerLow,
        minWidth: 0,
      }}
    >
      <Typography variant="overline" color="text.secondary" component="p">
        {label}
      </Typography>
      <Typography
        variant="h6"
        component="p"
        sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: valueColor }}
        noWrap
      >
        {value}
      </Typography>
      {hint ? (
        <Typography variant="caption" color="text.secondary" component="p">
          {hint}
        </Typography>
      ) : null}
    </Paper>
  );
}

interface CashSaleRowProps {
  readonly sale: CashSaleEntry;
}

/** One register line: who bought, the package, how much, how and when. */
function CashSaleRow({ sale }: CashSaleRowProps) {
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
            {sale.userName}
          </Typography>
          <Chip
            size="small"
            variant="outlined"
            label="Paquete"
            sx={{ height: 22, flexShrink: 0 }}
          />
          <Chip
            size="small"
            variant="outlined"
            label={paymentMethodLabel(sale.method)}
            sx={{ height: 22, flexShrink: 0 }}
          />
        </Stack>
        <Typography
          variant="subtitle2"
          sx={{ fontWeight: 700, color: 'primary.main', whiteSpace: 'nowrap' }}
        >
          {formatCurrency(sale.amount)}
        </Typography>
      </Stack>
      {sale.note ? (
        <Typography variant="body2" color="text.secondary" component="p" sx={{ mt: 0.25 }}>
          {sale.note}
        </Typography>
      ) : null}
      <Stack
        direction="row"
        spacing={1}
        sx={{ alignItems: 'baseline', justifyContent: 'space-between', mt: 0.25 }}
      >
        <Typography variant="caption" color="text.secondary">
          Periodo {formatMonthPeriod(sale.period)}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {formatCalendarDate(sale.paidAt)}
        </Typography>
      </Stack>
      {sale.receivedBy ? (
        <Typography variant="caption" color="text.secondary" component="p" noWrap>
          {`Cobrado por ${sale.receivedBy}`}
        </Typography>
      ) : null}
    </Paper>
  );
}

interface MovementRowProps {
  readonly movement: CashMovement;
  readonly onDelete: (movement: CashMovement) => void;
}

/** One manual income/expense line with its delete action. */
function MovementRow({ movement, onDelete }: MovementRowProps) {
  const theme = useTheme();
  const isIncome = movement.kind === 'income';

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
        display: 'flex',
        alignItems: 'center',
        gap: 1,
      }}
    >
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <Chip
            size="small"
            label={CASH_MOVEMENT_KIND_LABELS[movement.kind]}
            color={isIncome ? 'success' : 'error'}
            variant="outlined"
            sx={{ height: 22 }}
          />
          <Typography variant="subtitle2" sx={{ fontWeight: 700, minWidth: 0 }} noWrap>
            {movement.concept}
          </Typography>
        </Stack>
        {movement.note ? (
          <Typography variant="body2" color="text.secondary" component="p" noWrap>
            {movement.note}
          </Typography>
        ) : null}
        <Typography variant="caption" color="text.secondary">
          {formatCalendarDate(movement.happenedAt)}
        </Typography>
      </Box>
      <Typography
        variant="subtitle2"
        sx={{
          fontWeight: 700,
          whiteSpace: 'nowrap',
          fontVariantNumeric: 'tabular-nums',
          color: isIncome ? 'success.main' : 'error.main',
        }}
      >
        {`${isIncome ? '+' : '−'} ${formatCurrency(movement.amount)}`}
      </Typography>
      <IconButton
        aria-label={`Eliminar ${movement.concept}`}
        onClick={() => onDelete(movement)}
        sx={{ minWidth: 44, minHeight: 44 }}
      >
        <MaterialSymbol name="delete" size={20} />
      </IconButton>
    </Paper>
  );
}

/**
 * Admin cash register. The operator picks a window, reads the money collected,
 * adds manual income/expense lines and audits the credit-package sales behind
 * the totals.
 */
export function CashPage() {
  const theme = useTheme();
  const { color } = theme.tokens;
  const [preset, setPreset] = useState<CashPreset>('today');

  // Freeze the window per preset so the query key stays stable across renders.
  const range = useMemo(() => cashRangeForPreset(preset), [preset]);
  const cashQuery = useCash(range);
  const createMovement = useCreateCashMovement();
  const deleteMovement = useDeleteCashMovement();

  const register = cashQuery.data;
  const sales = register?.sales ?? [];
  const movements = register?.movements ?? [];
  const totals = register?.totals;
  const byMethod = totals?.byMethod ?? { cash: 0, card: 0, transfer: 0 };

  const [movementOpen, setMovementOpen] = useState(false);
  const [movementKind, setMovementKind] = useState<CashMovementKind>('income');
  const [movementAmount, setMovementAmount] = useState('');
  const [movementConcept, setMovementConcept] = useState('');
  const [movementNote, setMovementNote] = useState('');
  const [movementDate, setMovementDate] = useState(todayInputValue);
  const [movementError, setMovementError] = useState<string | null>(null);

  const [pendingDelete, setPendingDelete] = useState<CashMovement | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [toast, setToast] = useState<ToastMessage | null>(null);

  const openMovement = () => {
    setMovementKind('income');
    setMovementAmount('');
    setMovementConcept('');
    setMovementNote('');
    setMovementDate(todayInputValue());
    setMovementError(null);
    setMovementOpen(true);
  };

  const amountValue = Number(movementAmount);
  const amountValid =
    movementAmount.trim().length > 0 && Number.isFinite(amountValue) && amountValue >= 0;
  const conceptValid =
    movementConcept.trim().length > 0 && movementConcept.trim().length <= MAX_CONCEPT;
  const canSubmitMovement = amountValid && conceptValid;

  const submitMovement = () => {
    if (!canSubmitMovement) {
      return;
    }

    const happenedAt = movementInstant(movementDate);

    createMovement.mutate(
      {
        kind: movementKind,
        amount: amountValue,
        concept: movementConcept.trim(),
        ...(movementNote.trim().length > 0 ? { note: movementNote.trim() } : {}),
        ...(happenedAt ? { happenedAt } : {}),
      },
      {
        onSuccess: () => {
          setMovementOpen(false);
          setToast({ severity: 'success', message: 'Movimiento agregado.' });
        },
        onError: (error) => setMovementError(describeMutationError(error)),
      },
    );
  };

  const requestDelete = (movement: CashMovement) => {
    setDeleteError(null);
    setPendingDelete(movement);
  };

  const confirmDelete = () => {
    if (!pendingDelete) {
      return;
    }

    deleteMovement.mutate(pendingDelete.id, {
      onSuccess: () => {
        setPendingDelete(null);
        setToast({ severity: 'success', message: 'Movimiento eliminado.' });
      },
      onError: (error) => setDeleteError(describeMutationError(error)),
    });
  };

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
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1}
          sx={{ alignItems: { sm: 'center' }, justifyContent: 'space-between' }}
        >
          <Box>
            <Typography variant="h4" component="h1">
              Caja
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Ventas de paquetes, ingresos y egresos del período seleccionado.
            </Typography>
          </Box>
          <Button
            variant="contained"
            onClick={openMovement}
            startIcon={<MaterialSymbol name="add" size={20} />}
            sx={{ minHeight: 44, flexShrink: 0 }}
          >
            Agregar movimiento
          </Button>
        </Stack>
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
              gap: 1.5,
              gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, 1fr)' },
              background: `linear-gradient(140deg, ${alpha(
                color.primaryContainer,
                0.16,
              )}, ${color.surfaceContainerLow} 70%)`,
              borderColor: alpha(color.primaryContainer, 0.4),
            }}
          >
            <StatTile
              label="Ventas"
              value={formatCurrency(totals?.sales ?? 0)}
              hint={`${totals?.count ?? 0} ${(totals?.count ?? 0) === 1 ? 'venta' : 'ventas'}`}
              tone="accent"
            />
            <StatTile
              label="Ingresos"
              value={formatCurrency(totals?.income ?? 0)}
              tone="positive"
            />
            <StatTile
              label="Egresos"
              value={formatCurrency(totals?.expense ?? 0)}
              tone="negative"
            />
            <StatTile label="Neto" value={formatCurrency(totals?.net ?? 0)} tone="accent" />
          </Card>

          <Card component="section" aria-label="Desglose por método de pago" sx={{ p: 2 }}>
            <Typography variant="subtitle2" component="h2" sx={{ mb: 1.5 }}>
              Por método de pago
            </Typography>
            <Box
              sx={{
                display: 'grid',
                gap: 1,
                gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(3, 1fr)' },
              }}
            >
              {PAYMENT_METHODS.map((method) => (
                <Stack
                  key={method}
                  direction="row"
                  sx={{ alignItems: 'baseline', justifyContent: 'space-between' }}
                >
                  <Typography variant="body2" color="text.secondary">
                    {PAYMENT_METHOD_LABELS[method]}
                  </Typography>
                  <Typography
                    variant="subtitle2"
                    sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
                  >
                    {formatCurrency(byMethod[method])}
                  </Typography>
                </Stack>
              ))}
            </Box>
          </Card>

          <Card component="section" aria-label="Movimientos manuales" sx={{ p: 2 }}>
            <Stack
              direction="row"
              spacing={1}
              sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1.5 }}
            >
              <Typography variant="subtitle2" component="h2">
                Movimientos manuales
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {movements.length}
              </Typography>
            </Stack>
            {movements.length === 0 ? (
              <Alert severity="info">No hay movimientos manuales en este período.</Alert>
            ) : (
              <Stack component="ul" spacing={1} sx={{ listStyle: 'none', m: 0, p: 0 }}>
                {movements.map((movement) => (
                  <MovementRow key={movement.id} movement={movement} onDelete={requestDelete} />
                ))}
              </Stack>
            )}
          </Card>

          <Box>
            <Stack
              direction="row"
              spacing={1}
              sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1 }}
            >
              <Typography variant="subtitle2" component="h2">
                Ventas de paquetes
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {sales.length}
              </Typography>
            </Stack>
            {sales.length === 0 ? (
              <Alert severity="info">No hay ventas registradas en este período.</Alert>
            ) : (
              <Stack component="ul" spacing={1} sx={{ listStyle: 'none', m: 0, p: 0 }}>
                {sales.map((sale) => (
                  <CashSaleRow key={sale.id} sale={sale} />
                ))}
              </Stack>
            )}
          </Box>
        </Stack>
      </QueryStateBoundary>

      <FormDialog
        open={movementOpen}
        title="Agregar movimiento"
        submitLabel="Guardar"
        isSubmitting={createMovement.isPending}
        submitDisabled={!canSubmitMovement}
        error={movementError}
        onClose={() => setMovementOpen(false)}
        onSubmit={submitMovement}
      >
        <Stack spacing={2} sx={{ pt: 1 }}>
          <ToggleButtonGroup
            exclusive
            size="small"
            value={movementKind}
            onChange={(_event, value: CashMovementKind | null) => {
              if (value !== null) setMovementKind(value);
            }}
            aria-label="Tipo de movimiento"
            sx={{ alignSelf: 'flex-start' }}
          >
            {CASH_MOVEMENT_KINDS.map((kind) => (
              <ToggleButton key={kind} value={kind} sx={{ minHeight: 44, px: 2 }}>
                {CASH_MOVEMENT_KIND_LABELS[kind]}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>

          <TextField
            label="Monto"
            type="number"
            value={movementAmount}
            onChange={(event) => setMovementAmount(event.target.value)}
            error={movementAmount.length > 0 && !amountValid}
            helperText={
              movementAmount.length > 0 && !amountValid
                ? 'Ingresá un monto mayor o igual a cero.'
                : 'Importe del movimiento.'
            }
            slotProps={{ htmlInput: { min: 0, step: 100 } }}
            fullWidth
            required
          />

          <TextField
            label="Concepto"
            value={movementConcept}
            onChange={(event) => setMovementConcept(event.target.value)}
            error={movementConcept.length > MAX_CONCEPT}
            helperText={
              movementConcept.length > MAX_CONCEPT
                ? `Máximo ${MAX_CONCEPT} caracteres.`
                : 'Qué representa este movimiento.'
            }
            slotProps={{ htmlInput: { maxLength: MAX_CONCEPT } }}
            fullWidth
            required
          />

          <TextField
            label="Nota"
            value={movementNote}
            onChange={(event) => setMovementNote(event.target.value)}
            helperText="Opcional."
            slotProps={{ htmlInput: { maxLength: MAX_NOTE } }}
            fullWidth
          />

          <TextField
            label="Fecha"
            type="date"
            value={movementDate}
            onChange={(event) => setMovementDate(event.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
            fullWidth
          />
        </Stack>
      </FormDialog>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Eliminar movimiento"
        description={
          pendingDelete ? `¿Eliminar "${pendingDelete.concept}" del registro de caja?` : ''
        }
        confirmLabel="Eliminar"
        isSubmitting={deleteMovement.isPending}
        error={deleteError}
        onConfirm={confirmDelete}
        onClose={() => setPendingDelete(null)}
      />

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Stack>
  );
}
