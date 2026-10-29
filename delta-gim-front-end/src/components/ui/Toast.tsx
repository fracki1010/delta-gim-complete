import Alert from '@mui/material/Alert';
import Snackbar from '@mui/material/Snackbar';
import type { AlertColor } from '@mui/material/Alert';
import { ApiError } from '../../lib/api-client';

export interface ToastMessage {
  readonly message: string;
  readonly severity: AlertColor;
}

/** Member-facing copy for the booking/waitlist error codes we can recover from. */
const ERROR_MESSAGES: Record<string, string> = {
  SESSION_FULL: 'Esta clase acaba de llenarse.',
  ALREADY_BOOKED: 'Ya tienes una reserva para esta clase.',
  SESSION_STARTED: 'Esta clase ya comenzó.',
  SESSION_CANCELLED: 'Esta clase fue cancelada.',
  SESSION_AVAILABLE: 'Se liberó un lugar: reserva en lugar de esperar.',
  ALREADY_WAITLISTED: 'Ya estás en la lista de espera.',
};

/** Map a mutation failure to member-facing copy; unknown errors stay generic. */
export function describeMutationError(error: unknown): string {
  if (error instanceof ApiError) {
    return ERROR_MESSAGES[error.code] ?? error.message;
  }
  return 'Algo salió mal. Inténtalo de nuevo.';
}

export interface ToastProps {
  readonly toast: ToastMessage | null;
  readonly onClose: () => void;
}

/** Bottom-anchored feedback snackbar; leaves room for the iOS home indicator. */
export function Toast({ toast, onClose }: ToastProps) {
  return (
    <Snackbar
      open={toast !== null}
      autoHideDuration={4000}
      onClose={onClose}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      // No bottom navigation to clear anymore: keep a small safe-area gutter.
      sx={{
        bottom: {
          xs: 'calc(16px + env(safe-area-inset-bottom))',
          sm: 24,
        },
      }}
    >
      <Alert
        severity={toast?.severity ?? 'info'}
        variant="filled"
        onClose={onClose}
        sx={{ width: '100%' }}
      >
        {toast?.message ?? ''}
      </Alert>
    </Snackbar>
  );
}
