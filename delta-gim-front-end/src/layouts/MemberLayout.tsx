import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { Outlet } from 'react-router';

/** Member area shell. Access is gated by `RequireRole` in the router. */
export function MemberLayout() {
  return (
    <Box sx={{ p: { xs: 2, md: 4 } }}>
      <Typography variant="overline" color="text.secondary">
        Member area
      </Typography>
      <Outlet />
    </Box>
  );
}
