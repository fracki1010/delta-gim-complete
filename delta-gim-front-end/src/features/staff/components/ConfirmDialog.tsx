import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import { BottomSheet } from '../../../components/ui/BottomSheet';

export interface ConfirmDialogProps {
  readonly open: boolean;
  readonly title: string;
  readonly description: string;
  readonly confirmLabel: string;
  readonly isSubmitting?: boolean;
  readonly error?: string | null;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
}

/** Confirmation gate for destructive staff actions. */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  isSubmitting = false,
  error,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  return (
    <BottomSheet
      open={open}
      title={title}
      onClose={onClose}
      footer={
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
          <Button onClick={onClose} disabled={isSubmitting}>
            Cancelar
          </Button>
          <Button color="error" variant="contained" onClick={onConfirm} disabled={isSubmitting}>
            {confirmLabel}
          </Button>
        </Box>
      }
    >
      {error ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      ) : null}
      {description}
    </BottomSheet>
  );
}
