import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { Outlet, useLocation } from 'react-router';
import { brandTokens } from '../theme/tokens';

export function RootLayout() {
  const { pathname } = useLocation();
  // The login screen owns the full viewport: its hero carries the wordmark, so
  // the global brand bar would only repeat it and steal vertical space.
  const showBrandBar = pathname !== '/login';

  return (
    <Box
      sx={{
        minHeight: '100vh',
        '@supports (min-height: 100dvh)': { minHeight: '100dvh' },
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {showBrandBar ? (
        <Box
          component="header"
          sx={{
            px: { xs: 2, md: 4 },
            py: 2,
            borderBottom: 1,
            borderColor: 'divider',
          }}
        >
          <Typography
            variant="h6"
            component="p"
            sx={{ fontFamily: brandTokens.font.headline, m: 0 }}
          >
            DELTA GIM
          </Typography>
        </Box>
      ) : null}
      <Box component="main" sx={{ flexGrow: 1 }}>
        <Outlet />
      </Box>
    </Box>
  );
}
