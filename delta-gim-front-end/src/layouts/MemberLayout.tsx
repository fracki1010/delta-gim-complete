import AppBar from '@mui/material/AppBar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { alpha, useTheme } from '@mui/material/styles';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { UserMenu } from '../components/auth/UserMenu';
import { BrandLogo } from '../components/ui/BrandLogo';
import { MaterialSymbol } from '../components/ui/MaterialSymbol';
import { NotificationBell } from '../features/notifications/components/NotificationBell';
import { MemberQrButton } from '../features/users/components/MemberQrButton';
import { chromeSurface } from '../theme/chrome';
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

/**
 * Tabs rendered in the app bar. Perfil is deliberately excluded: it is reached
 * through the account avatar in the top-right corner.
 */
const NAV_DESTINATIONS = [BOOKING, MY_CLASSES, COACH, HELP] as const;

function resolveDestination(pathname: string) {
  if (pathname.startsWith(MY_CLASSES.path)) return MY_CLASSES;
  if (pathname.startsWith(COACH.path)) return COACH;
  if (pathname.startsWith(HELP.path)) return HELP;
  if (pathname.startsWith(PROFILE.path)) return PROFILE;
  return BOOKING;
}

interface DestinationTabsProps {
  readonly activePath: string;
  readonly onNavigate: (path: string) => void;
  /** Phones scroll the row horizontally; desktops lay the tabs inline. */
  readonly scrollable: boolean;
}

/** Destination tabs shared by the mobile second row and the desktop app bar row. */
function DestinationTabs({ activePath, onNavigate, scrollable }: DestinationTabsProps) {
  const theme = useTheme();

  return (
    <Box
      component="nav"
      aria-label="Destinos del socio"
      sx={{
        display: 'flex',
        alignItems: 'stretch',
        gap: 0.5,
        minWidth: 0,
        ...(scrollable
          ? {
              width: '100%',
              overflowX: 'auto',
              overflowY: 'hidden',
              // Keep the scroll affordance without drawing a scrollbar.
              scrollbarWidth: 'none',
              '&::-webkit-scrollbar': { display: 'none' },
            }
          : { mr: 1 }),
      }}
    >
      {NAV_DESTINATIONS.map((destination) => {
        const selected = destination.path === activePath;
        return (
          <Button
            key={destination.path}
            size="small"
            onClick={() => onNavigate(destination.path)}
            aria-current={selected ? 'page' : undefined}
            startIcon={<MaterialSymbol name={destination.icon} size={18} />}
            sx={{
              position: 'relative',
              flexShrink: 0,
              // Thumb-friendly on phones; the underline marks the active tab.
              minHeight: 44,
              minWidth: 44,
              px: { xs: 1.5, lg: 2 },
              borderRadius: 2,
              color: selected ? 'primary.main' : 'text.secondary',
              fontWeight: selected ? 700 : 500,
              bgcolor: selected ? alpha(theme.tokens.color.primaryContainer, 0.12) : 'transparent',
              '&:hover': {
                bgcolor: alpha(theme.tokens.color.primaryContainer, selected ? 0.16 : 0.08),
              },
              '&::after': {
                content: '""',
                position: 'absolute',
                insetInline: 12,
                bottom: 2,
                height: 2,
                borderRadius: 1,
                bgcolor: selected ? 'primary.main' : 'transparent',
              },
            }}
          >
            {destination.label}
          </Button>
        );
      })}
    </Box>
  );
}

/**
 * Member area shell. Owns the app bar and the destinations navigation so they
 * stay mounted across member route changes. Phones get the tabs in a second,
 * horizontally scrollable app-bar row; tablets and desktops get them inline in
 * the main row. Perfil lives in the account avatar on the right. Access is gated
 * by the router guards.
 */
export function MemberLayout() {
  const theme = useTheme();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const active = resolveDestination(pathname);
  // When the environment has no matchMedia (for example jsdom), the query
  // resolves to false and the compact, two-row shell renders.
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
        <Toolbar
          disableGutters
          sx={{
            flexDirection: 'column',
            alignItems: 'stretch',
            gap: 0.5,
            px: { xs: 1.5, md: 4 },
          }}
        >
          <Box
            sx={{
              width: '100%',
              maxWidth: { xs: '100%', md: MEMBER_CONTENT_MAX_WIDTH },
              mx: 'auto',
              minHeight: { xs: 56, md: 64 },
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
                <Typography
                  variant="caption"
                  color="text.secondary"
                  noWrap
                  data-testid="member-section-title"
                >
                  {active.label}
                </Typography>
              )}
            </Box>

            {isDesktop ? (
              <DestinationTabs activePath={active.path} onNavigate={navigate} scrollable={false} />
            ) : null}

            <NotificationBell />
            <MemberQrButton />
            <UserMenu profilePath="/member/perfil" />
          </Box>

          {isDesktop ? null : (
            <Box sx={{ width: '100%', maxWidth: '100%', mx: 'auto', pb: 0.5 }}>
              <DestinationTabs activePath={active.path} onNavigate={navigate} scrollable />
            </Box>
          )}
        </Toolbar>
      </AppBar>

      <Box
        sx={{
          flexGrow: 1,
          // Leave room for the home indicator on iOS; the sticky app bar already
          // occupies its own layout space, so no bottom nav offset is needed.
          pb: 'env(safe-area-inset-bottom)',
        }}
      >
        <Outlet />
      </Box>
    </Box>
  );
}
