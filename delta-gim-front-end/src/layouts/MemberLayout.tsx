import AppBar from '@mui/material/AppBar';
import BottomNavigation from '@mui/material/BottomNavigation';
import BottomNavigationAction from '@mui/material/BottomNavigationAction';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { UserMenu } from '../components/auth/UserMenu';
import { MaterialSymbol } from '../components/ui/MaterialSymbol';
import { NotificationBell } from '../features/notifications/components/NotificationBell';

const BOOKING = { path: '/member', label: 'Reservar', icon: 'calendar_month' } as const;
const MY_CLASSES = {
  path: '/member/mis-clases',
  label: 'Mis Clases',
  icon: 'event_available',
} as const;
const COACH = { path: '/member/coach', label: 'Coach', icon: 'sports' } as const;
const HELP = { path: '/member/ayuda', label: 'Ayuda', icon: 'help' } as const;

const DESTINATIONS = [BOOKING, MY_CLASSES, COACH, HELP] as const;

function resolveDestination(pathname: string) {
  if (pathname.startsWith(MY_CLASSES.path)) return MY_CLASSES;
  if (pathname.startsWith(COACH.path)) return COACH;
  if (pathname.startsWith(HELP.path)) return HELP;
  return BOOKING;
}

/**
 * Member area shell. Owns the app bar and bottom navigation so both stay
 * mounted across member route changes. Access is gated by the router guards.
 */
export function MemberLayout() {
  const theme = useTheme();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const active = resolveDestination(pathname);
  const { color } = theme.tokens;

  return (
    <Box sx={{ minHeight: '100%', display: 'flex', flexDirection: 'column' }}>
      <AppBar
        position="sticky"
        elevation={0}
        sx={{
          bgcolor: color.surfaceContainerLowest,
          backgroundImage: 'none',
          borderBottom: 1,
          borderColor: 'divider',
        }}
      >
        <Toolbar sx={{ gap: 1 }}>
          <Box sx={{ flexGrow: 1, minWidth: 0 }}>
            <Typography variant="h6" component="p" noWrap>
              delta-gim
            </Typography>
            <Typography variant="caption" color="text.secondary" noWrap>
              {active.label}
            </Typography>
          </Box>
          <NotificationBell />
          <UserMenu />
        </Toolbar>
      </AppBar>

      <Box sx={{ flexGrow: 1, pb: 10 }}>
        <Outlet />
      </Box>

      <Paper
        component="nav"
        elevation={0}
        sx={{
          position: 'fixed',
          insetInline: 0,
          bottom: 0,
          zIndex: theme.zIndex.appBar,
          borderTop: 1,
          borderColor: 'divider',
          bgcolor: color.surfaceContainerLowest,
        }}
      >
        <BottomNavigation
          showLabels
          value={active.path}
          onChange={(_event, value) => navigate(String(value))}
          sx={{ bgcolor: 'transparent' }}
        >
          {DESTINATIONS.map((destination) => (
            <BottomNavigationAction
              key={destination.path}
              value={destination.path}
              label={destination.label}
              icon={<MaterialSymbol name={destination.icon} />}
            />
          ))}
        </BottomNavigation>
      </Paper>
    </Box>
  );
}
