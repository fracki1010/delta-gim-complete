import type { ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';

export interface FormDialogProps {
  readonly open: boolean;
  readonly title: string;
  readonly submitLabel: string;
  readonly isSubmitting?: boolean;
  /** Blocks submit until the form holds a valid value. */
  readonly submitDisabled?: boolean;
  /** API or validation failure shown inside the dialog without closing it. */
  readonly error?: string | null;
  readonly onClose: () => void;
  readonly onSubmit: () => void;
  readonly children: ReactNode;
}

/** Dialog-backed form with a single submit path and inline error feedback. */
export function FormDialog({
  open,
  title,
  submitLabel,
  isSubmitting = false,
  submitDisabled = false,
  error,
  onClose,
  onSubmit,
  children,
}: FormDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <DialogTitle>{title}</DialogTitle>
        <DialogContent>
          <Alert severity="error" sx={{ mb: 2, display: error ? 'flex' : 'none' }}>
            {error ?? ''}
          </Alert>
          {children}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={isSubmitting}>
            Cancelar
          </Button>
          <Button type="submit" variant="contained" disabled={isSubmitting || submitDisabled}>
            {submitLabel}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
