import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { formatPassInstant } from '../lib/format';
import type { CreditMovement, CreditMovementType } from '../types';

/** Spanish label for each movement kind, shared by members and staff. */
export const CREDIT_MOVEMENT_LABELS: Record<CreditMovementType, string> = {
  grant: 'Créditos otorgados',
  consume: 'Reserva de clase',
  refund: 'Devolución por cancelación',
};

const MOVEMENT_ICONS: Record<CreditMovementType, string> = {
  grant: 'add_circle',
  consume: 'confirmation_number',
  refund: 'undo',
};

const CREDIT_COLOR: Record<CreditMovementType, string> = {
  grant: 'success.main',
  refund: 'success.main',
  consume: 'text.secondary',
};

function signedCredits(movement: CreditMovement): string {
  return `${movement.type === 'consume' ? '-' : '+'}${movement.credits}`;
}

export interface CreditHistoryProps {
  readonly movements: readonly CreditMovement[];
  readonly emptyMessage?: string;
}

/**
 * Credit movement timeline: grants, booking consumptions and cancellation
 * refunds, newest first. Presentational only — callers own loading and error
 * states so the member dialog and the staff console can present them in their
 * own layout.
 */
export function CreditHistory({
  movements,
  emptyMessage = 'Aún no hay movimientos de créditos.',
}: CreditHistoryProps) {
  const theme = useTheme();

  if (movements.length === 0) {
    return <Alert severity="info">{emptyMessage}</Alert>;
  }

  return (
    <Stack spacing={1} component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
      {movements.map((movement) => (
        <Paper
          key={movement.id}
          component="li"
          elevation={0}
          data-testid="credit-movement"
          data-movement-type={movement.type}
          sx={{
            p: 1.5,
            borderRadius: 2,
            bgcolor: theme.tokens.color.surfaceContainerLow,
            border: 1,
            borderColor: 'divider',
          }}
        >
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'flex-start' }}>
            <MaterialSymbol name={MOVEMENT_ICONS[movement.type]} size={22} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                {CREDIT_MOVEMENT_LABELS[movement.type]}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {movement.type === 'grant'
                  ? `${formatPassInstant(movement.at)} · Vence ${formatPassInstant(
                      movement.expiresAt,
                    )}`
                  : `${movement.activityName ?? 'Clase'} · ${formatPassInstant(movement.at)}`}
              </Typography>
              {movement.type !== 'grant' && movement.startsAt ? (
                <Typography variant="caption" color="text.secondary">
                  Clase: {formatPassInstant(movement.startsAt)}
                </Typography>
              ) : null}
            </Box>
            <Typography
              variant="subtitle1"
              sx={{ fontWeight: 700, color: CREDIT_COLOR[movement.type], whiteSpace: 'nowrap' }}
            >
              {signedCredits(movement)}
            </Typography>
          </Stack>
        </Paper>
      ))}
    </Stack>
  );
}
