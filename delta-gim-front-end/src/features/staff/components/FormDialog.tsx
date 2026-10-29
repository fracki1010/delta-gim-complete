import { useId } from 'react';
import type { ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import { BottomSheet } from '../../../components/ui/BottomSheet';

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

/** Bottom-sheet form with a single submit path and inline error feedback. */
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
  const formId = useId();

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
          <Button
            type="submit"
            form={formId}
            variant="contained"
            disabled={isSubmitting || submitDisabled}
          >
            {submitLabel}
          </Button>
        </Box>
      }
    >
      <Box
        component="form"
        id={formId}
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <Alert severity="error" sx={{ mb: 2, display: error ? 'flex' : 'none' }}>
          {error ?? ''}
        </Alert>
        {children}
      </Box>
    </BottomSheet>
  );
}
