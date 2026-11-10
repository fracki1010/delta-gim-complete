import { Component, useEffect } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useRouteError } from 'react-router';
import { MaterialSymbol } from '../components/ui/MaterialSymbol';

/** Reload the document, discarding whatever runtime state is broken. */
export function reloadApp(): void {
  window.location.reload();
}

/**
 * Spanish recovery screen shown instead of a white page. It lives inside the
 * theme providers so palette, typography, and touch-target tokens still apply.
 */
export function ErrorFallback() {
  return (
    <Box
      role="alert"
      sx={{
        minHeight: '100vh',
        '@supports (min-height: 100dvh)': { minHeight: '100dvh' },
        display: 'grid',
        placeItems: 'center',
        p: 2,
        bgcolor: 'background.default',
        color: 'text.primary',
      }}
    >
      <Paper
        elevation={0}
        sx={{
          width: '100%',
          maxWidth: 420,
          p: { xs: 3, sm: 4 },
          border: 1,
          borderColor: 'divider',
          borderRadius: 3,
          bgcolor: 'background.paper',
        }}
      >
        <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
          <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
            <Box sx={{ display: 'flex', color: 'error.main' }}>
              <MaterialSymbol name="error" size={26} />
            </Box>
            <Typography component="h1" variant="h5" sx={{ fontWeight: 600 }}>
              Algo salió mal
            </Typography>
          </Stack>
          <Typography variant="body2" color="text.secondary">
            Ocurrió un error inesperado. Podés recargar la aplicación para continuar.
          </Typography>
          <Button
            variant="contained"
            onClick={reloadApp}
            startIcon={<MaterialSymbol name="refresh" size={18} />}
            sx={{ minHeight: 44 }}
          >
            Recargar
          </Button>
        </Stack>
      </Paper>
    </Box>
  );
}

export interface ErrorBoundaryProps {
  readonly children: ReactNode;
}

interface ErrorBoundaryState {
  readonly error: Error | null;
}

/**
 * Last line of defence for render errors. A throwing subtree is replaced by the
 * Spanish fallback, so the document keeps a usable screen instead of going
 * blank. Chunk-load failures are handled earlier by the auto-reload guard, but
 * if one slips through it lands here too.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // eslint-disable-next-line no-console -- production crash evidence
    console.error('[ErrorBoundary] Uncaught render error', error, info.componentStack);
  }

  override render(): ReactNode {
    if (this.state.error) {
      return <ErrorFallback />;
    }

    return this.props.children;
  }
}

/**
 * Route-level counterpart used as the root `errorElement`. React Router swaps
 * only the route that failed, so navigation still works after a recovery.
 */
export function RouteErrorBoundary() {
  const error = useRouteError();

  useEffect(() => {
    // eslint-disable-next-line no-console -- production crash evidence
    console.error('[RouteErrorBoundary] Route render error', error);
  }, [error]);

  return <ErrorFallback />;
}
