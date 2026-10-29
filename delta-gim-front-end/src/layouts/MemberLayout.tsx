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
import { MemberQrButton } from '../features/users/components/MemberQrButton';
import { BOTTOM_NAV_HEIGHT, chromeSurface } from '../theme/chrome';

const BOOKING = { path: '/member', label: 'Reservar', icon: 'calendar_month' } as const;
const MY_CLASSES = {
  path: '/member/mis-clases',
  label: 'Mis Clases',
  icon: 'event_available',
} as const;
const COACH = { path: '/member/coach', label: 'Coach', icon: 'sports' } as const;
const HELP = { path: '/member/ayuda', label: 'Ayuda', icon: 'help' } as const;
const PROFILE = { path: '/member/perfil', label: 'Perfil', icon: 'person' } as const;

const DESTINATIONS = [BOOKING, MY_CLASSES, COACH, HELP, PROFILE] as const;

function resolveDestination(pathname: string) {
  if (pathname.startsWith(MY_CLASSES.path)) return MY_CLASSES;
  if (pathname.startsWith(COACH.path)) return COACH;
  if (pathname.startsWith(HELP.path)) return HELP;
  if (pathname.startsWith(PROFILE.path)) return PROFILE;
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

  return (
    <Box sx={{ minHeight: '100%', display: 'flex', flexDirection: 'column' }}>
      <AppBar
        position="sticky"
        elevation={0}
        sx={{
          ...chromeSurface(theme),
          borderBottom: 1,
          borderColor: 'divider',
          // Keep the bar below the status bar / notch in standalone mode.
          pt: 'env(safe-area-inset-top)',
        }}
      >
        <Toolbar sx={{ gap: 1 }}>
          <Box sx={{ flexGrow: 1, minWidth: 0 }}>
            <Typography variant="h6" component="p" noWrap>
              DELTA GIM
            </Typography>
            <Typography variant="caption" color="text.secondary" noWrap>
              {active.label}
            </Typography>
          </Box>
          <NotificationBell />
          <MemberQrButton />
          <UserMenu />
        </Toolbar>
      </AppBar>

      <Box
        sx={{
          flexGrow: 1,
          // Never let the fixed navigation cover the last row of content, and
          // leave room for the home indicator on iOS.
          pb: `calc(${BOTTOM_NAV_HEIGHT}px + env(safe-area-inset-bottom))`,
        }}
      >
        <Outlet />
      </Box>

      <Paper
        component="nav"
        elevation={0}
        sx={{
          ...chromeSurface(theme),
          position: 'fixed',
          insetInline: 0,
          bottom: 0,
          zIndex: theme.zIndex.appBar,
          borderTop: 1,
          borderColor: 'divider',
          pb: 'env(safe-area-inset-bottom)',
        }}
      >
        <BottomNavigation
          showLabels
          value={active.path}
          onChange={(_event, value) => navigate(String(value))}
          sx={{
            bgcolor: 'transparent',
            // Five destinations must fit a 320px screen: MUI's default 80px
            // minimum per action would overflow the bar.
            '& .MuiBottomNavigationAction-root': {
              color: 'text.secondary',
              minWidth: 0,
              px: 0.5,
            },
            '& .Mui-selected': { color: 'primary.main' },
            // 12px keeps the labels legible; the clamp stops a long label from
            // bleeding into its neighbour on a 320px screen.
            '& .MuiBottomNavigationAction-label': {
              fontSize: 12,
              maxWidth: '100%',
              px: 0.25,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            },
            '& .MuiBottomNavigationAction-label.Mui-selected': { fontWeight: 600 },
          }}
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
