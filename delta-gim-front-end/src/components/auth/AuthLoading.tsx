import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';

/** Deferred guard state used while the session bootstraps. Never redirects. */
export function AuthLoading() {
  return (
    <Box
      role="status"
      aria-live="polite"
      sx={{ minHeight: '40vh', display: 'grid', placeItems: 'center' }}
    >
      <CircularProgress size={28} aria-label="Cargando" />
    </Box>
  );
}
