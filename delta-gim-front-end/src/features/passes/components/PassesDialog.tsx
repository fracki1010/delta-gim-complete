import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useMyPasses } from '../hooks';
import { formatCredits, formatPassInstant } from '../lib/format';
import { PassList } from './PassList';

export interface PassesDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

/** The member's pass history, opened from the greeting pill. */
export function PassesDialog({ open, onClose }: PassesDialogProps) {
  const query = useMyPasses();
  const summary = query.data?.summary;

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Mis pases</DialogTitle>
      <DialogContent>
        {query.isPending ? (
          <Stack role="status" spacing={1.5} sx={{ py: 4, alignItems: 'center' }}>
            <CircularProgress size={28} />
            <Typography variant="body2" color="text.secondary">
              Cargando…
            </Typography>
          </Stack>
        ) : query.isError ? (
          <Alert severity="error">No pudimos cargar tus pases. Inténtalo de nuevo.</Alert>
        ) : (
          <>
            <Stack direction="row" spacing={1} sx={{ mb: 1.5, flexWrap: 'wrap' }}>
              <Chip
                size="small"
                color="primary"
                label={`${formatCredits(summary?.availableCredits ?? 0)} disponibles`}
              />
              <Chip
                size="small"
                variant="outlined"
                label={`${summary?.activePasses ?? 0} pases activos`}
              />
            </Stack>
            {summary?.nextExpiresAt ? (
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                Tu próximo pase vence el {formatPassInstant(summary.nextExpiresAt)}.
              </Typography>
            ) : null}
            <PassList
              passes={query.data?.passes ?? []}
              emptyMessage="Aún no tienes pases. Pídelos en recepción."
            />
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cerrar</Button>
      </DialogActions>
    </Dialog>
  );
}
