import AppBar from '@mui/material/AppBar';
import BottomNavigation from '@mui/material/BottomNavigation';
import BottomNavigationAction from '@mui/material/BottomNavigationAction';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { alpha, useTheme } from '@mui/material/styles';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { UserMenu } from '../components/auth/UserMenu';
import { BrandLogo } from '../components/ui/BrandLogo';
import { MaterialSymbol } from '../components/ui/MaterialSymbol';
import { PageTransition } from '../components/ui/PageTransition';
import { NotificationBell } from '../features/notifications/components/NotificationBell';
import { MemberQrButton } from '../features/users/components/MemberQrButton';
import { BOTTOM_NAV_HEIGHT, chromeSurface } from '../theme/chrome';
import { MEMBER_CONTENT_MAX_WIDTH } from './memberContent';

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
// The bottom bar keeps four thumb-friendly destinations; Perfil lives behind
// the app-bar avatar so it does not compete for the narrow phone width.
const BOTTOM_NAV_DESTINATIONS = [BOOKING, MY_CLASSES, COACH, HELP] as const;

function resolveDestination(pathname: string) {
  if (pathname.startsWith(MY_CLASSES.path)) return MY_CLASSES;
  if (pathname.startsWith(COACH.path)) return COACH;
  if (pathname.startsWith(HELP.path)) return HELP;
  if (pathname.startsWith(PROFILE.path)) return PROFILE;
  return BOOKING;
}

/**
 * Member area shell. Owns the app bar and the destinations navigation so they
 * stay mounted across member route changes: a bottom bar on phones and a
 * horizontal app-bar nav on tablets and desktops. Access is gated by the router
 * guards.
 */
export function MemberLayout() {
  const theme = useTheme();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const active = resolveDestination(pathname);
  // Phones keep the thumb-friendly bottom bar; tablets and desktops get a
  // horizontal nav in the app bar. When the environment has no matchMedia (for
  // example jsdom), the query resolves to false and the mobile shell renders.
  const isDesktop = useMediaQuery(theme.breakpoints.up('md'));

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
        <Toolbar sx={{ gap: 1, px: { xs: 2, md: 4 } }}>
          <Box
            sx={{
              width: '100%',
              maxWidth: { xs: '100%', md: MEMBER_CONTENT_MAX_WIDTH },
              mx: 'auto',
              display: 'flex',
              alignItems: 'center',
              gap: 1,
            }}
          >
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
              {isDesktop ? null : (
                <Typography variant="caption" color="text.secondary" noWrap>
                  {active.label}
                </Typography>
              )}
            </Box>

            {isDesktop ? (
              <Box
                component="nav"
                aria-label="Destinos del socio"
                sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mr: 1 }}
              >
                {DESTINATIONS.map((destination) => {
                  const selected = destination.path === active.path;
                  return (
                    <Button
                      key={destination.path}
                      size="small"
                      onClick={() => navigate(destination.path)}
                      aria-current={selected ? 'page' : undefined}
                      startIcon={<MaterialSymbol name={destination.icon} size={18} />}
                      sx={{
                        // Five destinations plus the brand and the actions have
                        // to fit a 900px app bar; the padding opens up at lg.
                        px: { md: 1, lg: 2 },
                        color: selected ? 'primary.main' : 'text.secondary',
                        fontWeight: selected ? 700 : 500,
                        bgcolor: selected
                          ? alpha(theme.tokens.color.primaryContainer, 0.12)
                          : 'transparent',
                        '&:hover': {
                          bgcolor: alpha(
                            theme.tokens.color.primaryContainer,
                            selected ? 0.16 : 0.08,
                          ),
                        },
                      }}
                    >
                      {destination.label}
                    </Button>
                  );
                })}
              </Box>
            ) : null}

            <NotificationBell />
            <MemberQrButton />
            <UserMenu profilePath="/member/perfil" />
          </Box>
        </Toolbar>
      </AppBar>

      <Box
        sx={{
          flexGrow: 1,
          // Never let the fixed navigation cover the last row of content, and
          // leave room for the home indicator on iOS. Desktop has no bottom bar.
          pb: {
            xs: `calc(${BOTTOM_NAV_HEIGHT}px + env(safe-area-inset-bottom))`,
            md: 0,
          },
        }}
      >
        <PageTransition>
          <Outlet />
        </PageTransition>
      </Box>

      {isDesktop ? null : (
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
              // Four destinations must fit a 320px screen: MUI's default 80px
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
            {BOTTOM_NAV_DESTINATIONS.map((destination) => (
              <BottomNavigationAction
                key={destination.path}
                value={destination.path}
                label={destination.label}
                icon={<MaterialSymbol name={destination.icon} />}
              />
            ))}
          </BottomNavigation>
        </Paper>
      )}
    </Box>
  );
}
