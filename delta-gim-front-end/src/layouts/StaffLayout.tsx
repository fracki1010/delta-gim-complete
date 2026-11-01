import { useState } from 'react';
import AppBar from '@mui/material/AppBar';
import Box from '@mui/material/Box';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import { Link, Outlet, useLocation } from 'react-router';
import { UserMenu } from '../components/auth/UserMenu';
import { BrandLogo } from '../components/ui/BrandLogo';
import { MaterialSymbol } from '../components/ui/MaterialSymbol';
import { PageTransition } from '../components/ui/PageTransition';
import { useAuth } from '../features/auth/hooks';
import {
  resolveStaffDestination,
  staffDestinationsForRoles,
  type StaffDestination,
} from '../features/staff/nav';
import { chromeSurface } from '../theme/chrome';

const DRAWER_WIDTH = 248;
/** Desktop content cap: wide enough for the two-column workspaces, not a wall. */
const CONTENT_MAX_WIDTH = 1280;

interface StaffNavigationProps {
  readonly destinations: readonly StaffDestination[];
  readonly activePath?: string;
  readonly onNavigate: () => void;
}

function StaffNavigation({ destinations, activePath, onNavigate }: StaffNavigationProps) {
  const theme = useTheme();
  const { color } = theme.tokens;

  return (
    <Box component="nav" aria-label="Destinos del personal" sx={{ px: 1, py: 1 }}>
      <List disablePadding>
        {destinations.map((destination) => {
          const isActive = destination.path === activePath;
          return (
            <ListItemButton
              key={destination.path}
              component={Link}
              to={destination.path}
              selected={isActive}
              aria-current={isActive ? 'page' : undefined}
              onClick={onNavigate}
              sx={{
                borderRadius: 2,
                mb: 0.5,
                color: 'text.secondary',
                '&.Mui-selected': { bgcolor: color.surfaceContainerHigh, color: color.onSurface },
                '&.Mui-selected:hover': { bgcolor: color.surfaceContainerHighest },
              }}
            >
              <ListItemIcon sx={{ minWidth: 36, color: 'inherit' }}>
                <MaterialSymbol name={destination.icon} />
              </ListItemIcon>
              <ListItemText primary={destination.label} />
            </ListItemButton>
          );
        })}
      </List>
    </Box>
  );
}

/**
 * Staff area shell. Owns the app bar and role-filtered drawer so both stay
 * mounted across staff route changes. Access is gated by the router guards.
 */
export function StaffLayout() {
  const theme = useTheme();
  const { roles } = useAuth();
  const { pathname } = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const destinations = staffDestinationsForRoles(roles);
  const active = resolveStaffDestination(pathname);

  const closeMobile = () => setMobileOpen(false);

  return (
    <Box
      sx={{
        display: 'flex',
        // `100dvh` tracks the standalone viewport as the mobile URL bar hides;
        // `100vh` stays as the fallback for older engines.
        minHeight: '100vh',
        '@supports (min-height: 100dvh)': { minHeight: '100dvh' },
      }}
    >
      <AppBar
        position="fixed"
        elevation={0}
        sx={{
          ...chromeSurface(theme),
          zIndex: theme.zIndex.drawer + 1,
          borderBottom: 1,
          borderColor: 'divider',
          // Keep the bar below the status bar / notch in standalone mode.
          pt: 'env(safe-area-inset-top)',
        }}
      >
        <Toolbar sx={{ gap: 1 }}>
          <IconButton
            color="inherit"
            edge="start"
            aria-label="Abrir navegación"
            onClick={() => setMobileOpen(true)}
            sx={{ display: { md: 'none' } }}
          >
            <MaterialSymbol name="menu" />
          </IconButton>
          <Box
            sx={{
              flexGrow: 1,
              minWidth: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: 0.25,
            }}
          >
            <BrandLogo height={26} radius={5} />
            <Typography variant="caption" component="p" color="text.secondary" noWrap>
              {active?.subtitle ?? 'Área del personal'}
            </Typography>
          </Box>
          <UserMenu />
        </Toolbar>
      </AppBar>

      <Drawer
        variant="permanent"
        data-testid="staff-desktop-drawer"
        sx={{
          display: { xs: 'none', md: 'block' },
          width: DRAWER_WIDTH,
          flexShrink: 0,
          '& .MuiDrawer-paper': {
            ...chromeSurface(theme),
            width: DRAWER_WIDTH,
            boxSizing: 'border-box',
            borderRight: 1,
            borderColor: 'divider',
            pt: 'env(safe-area-inset-top)',
            pb: 'env(safe-area-inset-bottom)',
          },
        }}
      >
        <Toolbar />
        <StaffNavigation
          destinations={destinations}
          activePath={active?.path}
          onNavigate={closeMobile}
        />
      </Drawer>

      <Drawer
        variant="temporary"
        open={mobileOpen}
        onClose={closeMobile}
        sx={{
          display: { xs: 'block', md: 'none' },
          '& .MuiDrawer-paper': {
            ...chromeSurface(theme),
            width: DRAWER_WIDTH,
            boxSizing: 'border-box',
            pt: 'env(safe-area-inset-top)',
            pb: 'env(safe-area-inset-bottom)',
          },
        }}
      >
        <Toolbar />
        <StaffNavigation
          destinations={destinations}
          activePath={active?.path}
          onNavigate={closeMobile}
        />
      </Drawer>

      <Box
        component="main"
        sx={{ flexGrow: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}
      >
        <Box sx={{ pt: 'env(safe-area-inset-top)' }}>
          <Toolbar />
        </Box>
        <Box
          data-testid="staff-content"
          sx={{
            flexGrow: 1,
            width: '100%',
            // The permanent sidebar already narrows the canvas; cap the reading
            // width on desktop so the two-column pages stay balanced.
            maxWidth: { md: CONTENT_MAX_WIDTH },
            mx: 'auto',
            p: { xs: 2, md: 4 },
            pb: {
              xs: 'calc(16px + env(safe-area-inset-bottom))',
              md: 'calc(32px + env(safe-area-inset-bottom))',
            },
          }}
        >
          <PageTransition>
            <Outlet />
          </PageTransition>
        </Box>
      </Box>
    </Box>
  );
}
