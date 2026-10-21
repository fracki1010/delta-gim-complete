import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { Outlet } from 'react-router';
import { UserMenu } from '../components/auth/UserMenu';

/** Staff area shell. Access is gated by `RequireAuth`/`RequireRole` in the router. */
export function StaffLayout() {
  return (
    <Box sx={{ p: { xs: 2, md: 4 } }}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
          mb: 2,
        }}
      >
        <Typography variant="overline" color="text.secondary">
          Staff area
        </Typography>
        <UserMenu />
      </Box>
      <Outlet />
    </Box>
  );
}
