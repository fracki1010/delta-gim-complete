import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider } from '@mui/material/styles';
import { GoogleOAuthProvider } from '@react-oauth/google';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router';
import { PwaUpdatePrompt } from '../components/pwa/PwaUpdatePrompt';
import { AuthProvider } from '../features/auth/context';
import { useLiveEvents } from '../features/live/useLiveEvents';
import { queryClient } from '../lib/query-client';
import { theme } from '../theme/theme';
import { ErrorBoundary } from './ErrorBoundary';
import { router } from './router';
import { SplashGate } from './SplashGate';

/**
 * Google Web Client ID; login is disabled until it is configured. The login
 * page surfaces the missing build-time configuration as an explicit error, so
 * the provider may safely receive an empty ID.
 */
const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';

/** Headless subscriber: keeps TanStack Query in sync with tenant live events. */
function LiveEvents() {
  useLiveEvents();
  return null;
}

/** Root composition: theme + baseline + query client + Google + auth + router. */
export function AppProviders() {
  return (
    <ThemeProvider theme={theme} defaultMode="dark">
      <CssBaseline />
      <SplashGate />
      <QueryClientProvider client={queryClient}>
        <GoogleOAuthProvider clientId={googleClientId}>
          <AuthProvider>
            <LiveEvents />
            {/* Keep the PWA prompt and providers mounted if a route crashes. */}
            <ErrorBoundary>
              <RouterProvider router={router} />
            </ErrorBoundary>
            <PwaUpdatePrompt />
          </AuthProvider>
        </GoogleOAuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
