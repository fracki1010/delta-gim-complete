import Box from '@mui/material/Box';
import { Outlet } from 'react-router';
import { SessionExpiryRedirect } from '../components/auth/SessionExpiryRedirect';

/**
 * App root. Each area (member, staff, public) owns its own chrome, so this
 * layout only establishes the full-height flex column and renders the route.
 */
export function RootLayout() {
  return (
    <Box
      sx={{
        minHeight: '100vh',
        '@supports (min-height: 100dvh)': { minHeight: '100dvh' },
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <SessionExpiryRedirect />
      <Box component="main" sx={{ flexGrow: 1 }}>
        <Outlet />
      </Box>
    </Box>
  );
}
