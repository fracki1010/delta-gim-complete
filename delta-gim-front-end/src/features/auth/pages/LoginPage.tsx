import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { GoogleLogin } from '@react-oauth/google';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useAuth } from '../hooks';
import { homePathForRoles } from '../roles';
import { ApiError } from '../../../lib/api-client';

interface LoginLocationState {
  from?: string;
}

function loginErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'ACCOUNT_PENDING') {
      return 'Your account is pending approval by an administrator.';
    }
    if (error.code === 'ACCOUNT_DISABLED') {
      return 'Your account has been disabled. Contact an administrator.';
    }
    if (error.status === 401) {
      return 'Google sign-in failed. Please try again.';
    }
    return error.message;
  }
  return 'Google sign-in failed. Please try again.';
}

/**
 * Google Identity Services entry point. The credential is exchanged with the
 * backend for httpOnly session cookies; the redirect target depends on roles.
 */
export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';
  const from = (location.state as LoginLocationState | null)?.from;

  const handleCredential = async (credential: string) => {
    setError(null);
    setIsSubmitting(true);
    try {
      const user = await login(credential);
      const target = from && from !== '/login' ? from : homePathForRoles(user.roles);
      navigate(target, { replace: true });
    } catch (cause) {
      setError(loginErrorMessage(cause));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: '60vh',
        display: 'grid',
        placeItems: 'center',
        px: 2,
        py: { xs: 4, md: 6 },
      }}
    >
      <Paper
        elevation={0}
        sx={{
          width: '100%',
          maxWidth: 420,
          p: { xs: 3, md: 4 },
          border: 1,
          borderColor: 'divider',
          bgcolor: 'background.paper',
        }}
      >
        <Stack spacing={2.5} sx={{ alignItems: 'center', textAlign: 'center' }}>
          <Stack spacing={0.5}>
            <Typography variant="h4" component="h1">
              Sign in to delta-gim
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Use your Google account. Access is granted by invitation.
            </Typography>
          </Stack>

          {error ? (
            <Alert severity="error" sx={{ width: '100%' }}>
              {error}
            </Alert>
          ) : null}

          {clientId ? (
            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5 }}>
              <GoogleLogin
                onSuccess={(response) => {
                  if (response.credential) {
                    void handleCredential(response.credential);
                  }
                }}
                onError={() => setError('Google sign-in was cancelled or failed.')}
                theme="filled_black"
                shape="pill"
                text="continue_with"
                width="320"
              />
              {isSubmitting ? (
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                  <CircularProgress size={16} aria-label="Signing in" />
                  <Typography variant="caption" color="text.secondary">
                    Signing in…
                  </Typography>
                </Stack>
              ) : null}
            </Box>
          ) : (
            <Alert severity="error" sx={{ width: '100%' }}>
              Configuration error: `VITE_GOOGLE_CLIENT_ID` is not configured for this build, so
              Google sign-in is disabled. Rebuild with the client ID to enable login.
            </Alert>
          )}
        </Stack>
      </Paper>
    </Box>
  );
}
