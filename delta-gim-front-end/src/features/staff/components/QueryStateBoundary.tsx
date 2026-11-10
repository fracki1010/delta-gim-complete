import type { ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { ApiError, isAuthExpiredError } from '../../../lib/api-client';
import { ForbiddenState } from './ForbiddenState';

export interface QueryStateBoundaryProps {
  readonly isLoading: boolean;
  readonly error: unknown;
  readonly isEmpty?: boolean;
  readonly emptyMessage?: string;
  readonly onRetry?: () => void;
  readonly children: ReactNode;
}

/**
 * Shared query states for staff pages. A `403` becomes a forbidden state, any
 * other failure an error alert, and an empty result stays a normal outcome.
 */
export function QueryStateBoundary({
  isLoading,
  error,
  isEmpty = false,
  emptyMessage = 'Aún no hay registros.',
  onRetry,
  children,
}: QueryStateBoundaryProps) {
  if (isLoading) {
    return (
      <Stack role="status" spacing={1.5} sx={{ py: 6, alignItems: 'center' }}>
        <CircularProgress size={28} />
        <Typography variant="body2" color="text.secondary">
          Cargando…
        </Typography>
      </Stack>
    );
  }

  if (error) {
    if (isAuthExpiredError(error)) {
      // The session-expiry listener is about to redirect to login; this page
      // must not flash a raw "la sesión expiró" data error first.
      return null;
    }

    if (error instanceof ApiError && error.status === 403) {
      return <ForbiddenState onRetry={onRetry} />;
    }

    return (
      <Alert
        severity="error"
        action={
          onRetry ? (
            <Button color="inherit" size="small" onClick={onRetry}>
              Reintentar
            </Button>
          ) : undefined
        }
      >
        <AlertTitle>No se pudieron cargar los datos</AlertTitle>
        {error instanceof Error ? error.message : 'Algo salió mal. Inténtalo de nuevo.'}
      </Alert>
    );
  }

  if (isEmpty) {
    return <Alert severity="info">{emptyMessage}</Alert>;
  }

  return <>{children}</>;
}
