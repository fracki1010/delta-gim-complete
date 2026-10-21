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
  SESSION_FULL: 'This class just filled up.',
  ALREADY_BOOKED: "You're already booked for this class.",
  SESSION_STARTED: 'This class has already started.',
  SESSION_CANCELLED: 'This class was cancelled.',
  SESSION_AVAILABLE: 'A spot opened up — book instead.',
  ALREADY_WAITLISTED: "You're already on the waitlist.",
};

/** Map a mutation failure to member-facing copy; unknown errors stay generic. */
export function describeMutationError(error: unknown): string {
  if (error instanceof ApiError) {
    return ERROR_MESSAGES[error.code] ?? error.message;
  }
  return 'Something went wrong. Please try again.';
}

export interface ToastProps {
  readonly toast: ToastMessage | null;
  readonly onClose: () => void;
}

/** Bottom-anchored feedback snackbar; sits above the member bottom navigation. */
export function Toast({ toast, onClose }: ToastProps) {
  return (
    <Snackbar
      open={toast !== null}
      autoHideDuration={4000}
      onClose={onClose}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      sx={{ bottom: { xs: 80, sm: 88 } }}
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
