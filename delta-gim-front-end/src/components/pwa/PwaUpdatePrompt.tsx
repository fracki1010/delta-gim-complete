import { useEffect, useRef } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { MaterialSymbol } from '../ui/MaterialSymbol';
import { BOTTOM_NAV_HEIGHT, chromeSurface } from '../../theme/chrome';

/** How often an open tab asks the service worker for a fresh deployment. */
const UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000;

/**
 * "New version available" banner. The app registers service workers in
 * `prompt` mode, so a waiting worker only takes over when the member accepts
 * the reload; dismissing keeps the running build until the next visit.
 */
export function PwaUpdatePrompt() {
  const theme = useTheme();
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const intervalRef = useRef<number | null>(null);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swScriptUrl, registration) {
      if (!registration) return;
      registrationRef.current = registration;
      // Check once the worker is ready, then keep a short interval: a long-lived
      // tab or installed PWA would otherwise serve a stale bundle for hours.
      void registration.update();
      if (intervalRef.current !== null) window.clearInterval(intervalRef.current);
      intervalRef.current = window.setInterval(() => {
        void registration.update();
      }, UPDATE_CHECK_INTERVAL_MS);
    },
  });

  useEffect(() => {
    // Returning to the tab is the best moment to look for a fresh deployment.
    const checkForUpdate = () => {
      void registrationRef.current?.update();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdate();
      }
    };
    window.addEventListener('focus', checkForUpdate);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      window.removeEventListener('focus', checkForUpdate);
      document.removeEventListener('visibilitychange', onVisible);
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, []);

  if (!needRefresh) return null;

  return (
    <Paper
      role="status"
      aria-live="polite"
      aria-atomic="true"
      elevation={0}
      sx={{
        ...chromeSurface(theme),
        position: 'fixed',
        left: '50%',
        transform: 'translateX(-50%)',
        // Phones keep it clear of the fixed member navigation and the iOS home
        // indicator; wider screens only need breathing room.
        bottom: {
          xs: `calc(${BOTTOM_NAV_HEIGHT}px + env(safe-area-inset-bottom) + 8px)`,
          md: 16,
        },
        width: 'calc(100% - 32px)',
        maxWidth: 560,
        zIndex: theme.zIndex.snackbar,
        border: 1,
        borderColor: 'divider',
        borderRadius: 3,
        p: 2,
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        // The copy needs the width on a phone: actions move under it there.
        flexDirection: { xs: 'column', sm: 'row' },
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, width: '100%', minWidth: 0 }}>
        <MaterialSymbol name="system_update" size={22} />
        <Typography variant="body2" sx={{ flexGrow: 1, minWidth: 0 }}>
          Hay una nueva versión disponible.
        </Typography>
      </Box>
      <Box
        sx={{
          display: 'flex',
          gap: 1,
          width: { xs: '100%', sm: 'auto' },
          justifyContent: { xs: 'flex-end', sm: 'flex-start' },
          flexShrink: 0,
        }}
      >
        <Button size="small" onClick={() => setNeedRefresh(false)} sx={{ minHeight: 44 }}>
          Ahora no
        </Button>
        <Button
          variant="contained"
          size="small"
          onClick={() => void updateServiceWorker(true)}
          startIcon={<MaterialSymbol name="refresh" size={18} />}
          sx={{ minHeight: 44 }}
        >
          Actualizar
        </Button>
      </Box>
    </Paper>
  );
}
