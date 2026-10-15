import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { Outlet } from 'react-router';

/** Staff area shell. Access is gated by `RequireRole` in the router. */
export function StaffLayout() {
  return (
    <Box sx={{ p: { xs: 2, md: 4 } }}>
      <Typography variant="overline" color="text.secondary">
        Staff area
      </Typography>
      <Outlet />
    </Box>
  );
}
