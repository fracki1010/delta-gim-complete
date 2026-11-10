import Alert from '@mui/material/Alert';
import Snackbar from '@mui/material/Snackbar';
import type { AlertColor } from '@mui/material/Alert';
import { ApiError, isAuthExpiredError } from '../../lib/api-client';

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
  NO_ACTIVE_PASS: 'No tienes un pase activo para reservar.',
  PASS_EXPIRED: 'Tu pase venció.',
  INSUFFICIENT_CREDITS: 'No tienes créditos suficientes para esta clase.',
  CREDIT_KIND_UNAVAILABLE: 'Esta clase necesita créditos de otro tipo.',
};

/** Map a mutation failure to member-facing copy; unknown errors stay generic. */
export function describeMutationError(error: unknown): string {
  if (isAuthExpiredError(error)) {
    // The session-expiry listener redirects to the login page; never present
    // this as a booking or feature failure.
    return '';
  }
  if (error instanceof ApiError) {
    return ERROR_MESSAGES[error.code] ?? error.message;
  }
  return 'Algo salió mal. Inténtalo de nuevo.';
}

export interface ToastProps {
  readonly toast: ToastMessage | null;
  readonly onClose: () => void;
}

/** Bottom-anchored feedback snackbar; sits above the member bottom navigation. */
export function Toast({ toast, onClose }: ToastProps) {
  return (
    <Snackbar
      open={toast !== null && toast.message.length > 0}
      autoHideDuration={4000}
      onClose={onClose}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      // Clear the fixed member navigation and the iOS home indicator.
      sx={{
        bottom: {
          xs: 'calc(80px + env(safe-area-inset-bottom))',
          sm: 88,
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
