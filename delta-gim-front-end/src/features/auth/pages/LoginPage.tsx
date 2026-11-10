import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { GoogleLogin } from '@react-oauth/google';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha, keyframes, useTheme } from '@mui/material/styles';
import { useAuth } from '../hooks';
import { homePathForRoles } from '../roles';
import { clearSessionExpired, hasSessionExpired } from '../session-expiry';
import { ApiError } from '../../../lib/api-client';
import { BrandLogo } from '../../../components/ui/BrandLogo';

interface LoginLocationState {
  from?: string;
}

/** Google Identity Services accepts a button width between 200 and 400 px. */
const MIN_GOOGLE_WIDTH = 200;
const MAX_GOOGLE_WIDTH = 400;
/** GIS `size="large"` renders a 40px-tall button; the wrapper must match it 1:1. */
const GOOGLE_BUTTON_HEIGHT = 40;
/** Query flag set by the session-expiry redirect so the login page can explain it. */
const EXPIRED_QUERY_PARAM = 'expired';
const EXPIRED_NOTICE = 'Tu sesión expiró. Volvé a iniciar sesión con Google.';

const riseIn = keyframes`
  from {
    opacity: 0;
    transform: translate3d(0, 18px, 0);
  }
  to {
    opacity: 1;
    transform: none;
  }
`;

const fadeIn = keyframes`
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
`;

function loginErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'ACCOUNT_PENDING') {
      return 'Tu cuenta está pendiente de aprobación por un administrador.';
    }
    if (error.code === 'ACCOUNT_DISABLED') {
      return 'Tu cuenta está deshabilitada. Contacta a un administrador.';
    }
    if (error.status === 401) {
      return 'No se pudo iniciar sesión con Google. Inténtalo de nuevo.';
    }
    return error.message;
  }
  return 'No se pudo iniciar sesión con Google. Inténtalo de nuevo.';
}

/** Monochrome Google "G" mark for the custom sign-in button. */
function GoogleMark() {
  return (
    <Box
      component="svg"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      sx={{ width: 20, height: 20, flexShrink: 0 }}
    >
      <path
        fill="currentColor"
        d="M21.35 11.1h-9.17v2.96h5.27c-.23 1.35-1.62 3.96-5.27 3.96-3.17 0-5.76-2.62-5.76-5.85s2.59-5.85 5.76-5.85c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.61 3.64 14.58 2.7 12.18 2.7 6.9 2.7 2.63 6.97 2.63 12.2s4.27 9.5 9.55 9.5c5.51 0 9.16-3.87 9.16-9.32 0-.63-.07-1.11-.16-1.58z"
      />
    </Box>
  );
}

/** The signature element: a huge, quiet delta bleeding off the hero corner. */
function DeltaOutline({ color }: { readonly color: string }) {
  return (
    <Box
      aria-hidden="true"
      sx={{
        position: 'absolute',
        top: { xs: '-4%', md: '-16%' },
        right: { xs: '-22%', md: '-9%' },
        width: { xs: '82vw', md: '46vw' },
        maxWidth: { xs: 460, md: 660 },
        color,
        opacity: { xs: 0.18, md: 0.14 },
        pointerEvents: 'none',
        animation: `${fadeIn} 1100ms ease-out both`,
        '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
      }}
    >
      <svg viewBox="0 0 100 100" width="100%" height="100%" focusable="false">
        <path d="M50 4 96 92H4Z" fill="none" stroke="currentColor" strokeWidth="0.7" />
      </svg>
    </Box>
  );
}

/**
 * Google Identity Services entry point. The credential is exchanged with the
 * backend for httpOnly session cookies; the redirect target depends on roles.
 *
 * Mobile: full-height hero over a bottom dock. Desktop: the same two panes
 * become a centered split. No card, no second accent hue.
 */
export function LoginPage() {
  const theme = useTheme();
  const { color, font } = theme.tokens;
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [expiredNotice, setExpiredNotice] = useState(
    () => new URLSearchParams(location.search).get(EXPIRED_QUERY_PARAM) === '1',
  );
  const [googleWidth, setGoogleWidth] = useState(320);
  const googleSlotRef = useRef<HTMLDivElement>(null);

  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';
  const from = (location.state as LoginLocationState | null)?.from;
  // A `?reg=` token comes from a shared role-registration link. It binds the
  // new account to that role grant, so it must travel with the credential.
  const registrationToken = new URLSearchParams(location.search).get('reg')?.trim() || undefined;

  // The GIS iframe needs a pixel width; keep it inside the dock at any size.
  useEffect(() => {
    const slot = googleSlotRef.current;
    if (!slot) {
      return;
    }

    const sync = () => {
      const measured = Math.floor(slot.getBoundingClientRect().width);
      if (measured > 0) {
        setGoogleWidth(Math.min(MAX_GOOGLE_WIDTH, Math.max(MIN_GOOGLE_WIDTH, measured)));
      }
    };

    sync();
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver(sync);
    observer.observe(slot);
    return () => observer.disconnect();
  }, []);

  // Consume the expiry flag once: keep the explanation visible but strip the
  // query parameter so reloads and later visits land on a clean login URL.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const flagInUrl = params.get(EXPIRED_QUERY_PARAM) === '1';
    const flagPending = hasSessionExpired();

    if (!flagInUrl && !flagPending) {
      return;
    }

    setExpiredNotice(true);
    clearSessionExpired();

    if (!flagInUrl) {
      return;
    }

    params.delete(EXPIRED_QUERY_PARAM);
    const search = params.toString();
    navigate(
      { pathname: location.pathname, search: search ? `?${search}` : '' },
      { replace: true, state: location.state },
    );
  }, [location.pathname, location.search, location.state, navigate]);

  const handleCredential = async (credential: string) => {
    setError(null);
    setIsSubmitting(true);
    try {
      const user = registrationToken
        ? await login(credential, registrationToken)
        : await login(credential);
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
        position: 'relative',
        minHeight: '100vh',
        '@supports (min-height: 100dvh)': { minHeight: '100dvh' },
        display: 'flex',
        flexDirection: 'column',
        bgcolor: color.surfaceWarm,
        color: 'text.primary',
        overflowX: 'hidden',
        overscrollBehavior: 'contain',
        touchAction: 'manipulation',
      }}
    >
      <Box
        sx={{
          display: 'flex',
          flexDirection: { xs: 'column', md: 'row' },
          flexGrow: 1,
          width: '100%',
          maxWidth: { md: 1120 },
          mx: 'auto',
        }}
      >
        <Box
          component="section"
          aria-label="DELTA GIM"
          sx={{
            position: 'relative',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'flex-end',
            flex: { xs: '1 1 auto', md: '1 1 56%' },
            minHeight: { xs: '54dvh', md: 'auto' },
            pl: { xs: 'max(20px, env(safe-area-inset-left))', md: 6 },
            pr: { xs: 'max(20px, env(safe-area-inset-right))', md: 6 },
            pt: { xs: 'calc(20px + env(safe-area-inset-top))', md: 6 },
            pb: { xs: 4, md: 6 },
          }}
        >
          <Box
            aria-hidden="true"
            sx={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              background: `radial-gradient(circle at 82% 16%, ${alpha(
                color.primaryContainer,
                0.2,
              )} 0%, transparent 58%)`,
              animation: `${fadeIn} 1300ms ease-out both`,
              '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
            }}
          />
          <DeltaOutline color={color.primaryContainer} />

          <Stack
            spacing={1.75}
            sx={{
              position: 'relative',
              zIndex: 1,
              animation: `${riseIn} 760ms cubic-bezier(0.22, 1, 0.36, 1) 120ms both`,
              '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
            }}
          >
            <Typography
              sx={{
                fontFamily: font.body,
                fontSize: '0.75rem',
                fontWeight: 600,
                letterSpacing: '0.22em',
                textTransform: 'uppercase',
                color: 'text.secondary',
              }}
            >
              Acceso de socios
            </Typography>

            <BrandLogo height={96} radius={12} />

            <Typography
              sx={{
                fontFamily: font.body,
                fontSize: { xs: '1rem', md: '1.125rem' },
                letterSpacing: '-0.01em',
                color: 'text.secondary',
              }}
            >
              Entrená. Reservá. Repetí.
            </Typography>
          </Stack>
        </Box>

        <Box
          component="section"
          aria-labelledby="login-heading"
          sx={{
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            flex: { xs: '0 0 auto', md: '0 0 440px' },
            pl: { xs: 'max(20px, env(safe-area-inset-left))', md: 5 },
            pr: { xs: 'max(20px, env(safe-area-inset-right))', md: 5 },
            pt: 2.5,
            pb: { xs: 'calc(20px + env(safe-area-inset-bottom))', md: 4 },
            animation: `${riseIn} 760ms cubic-bezier(0.22, 1, 0.36, 1) 220ms both`,
            '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
          }}
        >
          <Stack
            spacing={1.5}
            sx={{
              width: '100%',
              maxWidth: 400,
              mx: 'auto',
              my: { xs: 0, md: 'auto' },
            }}
          >
            <Box sx={{ mb: 0.5 }}>
              <Typography
                id="login-heading"
                component="h1"
                sx={{
                  fontFamily: font.headline,
                  fontSize: { xs: '1.5rem', md: '1.75rem' },
                  fontWeight: 600,
                  letterSpacing: '-0.02em',
                  lineHeight: 1.1,
                  m: 0,
                }}
              >
                Iniciar sesión{' '}
                <Box
                  component="span"
                  sx={{
                    display: 'block',
                    mt: 0.5,
                    fontFamily: font.body,
                    fontWeight: 400,
                    fontSize: '0.72em',
                    letterSpacing: '0.02em',
                    color: 'text.secondary',
                  }}
                >
                  en DELTA GIM
                </Box>
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1.25 }}>
                El acceso es por invitación.
              </Typography>
              {registrationToken ? (
                <Typography variant="body2" sx={{ mt: 0.5, color: 'text.secondary' }}>
                  Vas a registrarte con un enlace del gimnasio.
                </Typography>
              ) : null}
            </Box>

            {expiredNotice ? (
              <Alert severity="warning" sx={{ width: '100%', borderRadius: 2 }}>
                {EXPIRED_NOTICE}
              </Alert>
            ) : null}

            {error ? (
              <Alert severity="error" sx={{ width: '100%', borderRadius: 2 }}>
                {error}
              </Alert>
            ) : null}

            {clientId ? (
              <Box
                ref={googleSlotRef}
                sx={{ display: 'flex', justifyContent: 'center', width: '100%' }}
              >
                <Box
                  aria-busy={isSubmitting}
                  sx={{
                    position: 'relative',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: googleWidth,
                    height: GOOGLE_BUTTON_HEIGHT,
                    borderRadius: '999px',
                    transition: 'transform 120ms ease, box-shadow 160ms ease, opacity 120ms ease',
                    pointerEvents: isSubmitting ? 'none' : 'auto',
                    opacity: isSubmitting ? 0.6 : 1,
                    '&:active': { transform: 'scale(0.99)' },
                    '&:focus-within': {
                      boxShadow: `0 0 0 3px ${alpha(color.primaryContainer, 0.45)}`,
                    },
                    '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
                  }}
                >
                  {/* Decorative branded surface: the real control is the invisible GIS iframe. */}
                  <Box
                    aria-hidden="true"
                    sx={{
                      position: 'absolute',
                      inset: 0,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 1.25,
                      px: 2,
                      borderRadius: '999px',
                      bgcolor: color.primaryContainer,
                      color: color.onPrimary,
                      fontFamily: font.headline,
                      fontWeight: 700,
                      fontSize: '1rem',
                      letterSpacing: '-0.01em',
                      pointerEvents: 'none',
                    }}
                  >
                    <GoogleMark />
                    <Box component="span">Continuar con Google</Box>
                  </Box>

                  {/*
                    WHY THE GIS IFRAME MUST KEEP ITS NATIVE SIZE:
                    GIS only forwards clicks to its internal Google button, which is
                    ~40px tall and exactly `width` px wide. Stretching the iframe to the
                    wrapper (as this page used to) left most of the transparent surface
                    as dead space, so taps landed on nothing. The wrapper below is sized
                    to match the native GIS button 1:1, and the iframe is centered over
                    it. Never override the iframe's width/height/margin again — only
                    hide it. `opacity: 0` keeps it clickable; pointer-events stay on.
                  */}
                  <Box
                    sx={{
                      position: 'absolute',
                      inset: 0,
                      zIndex: 1,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      opacity: 0,
                      pointerEvents: 'auto',
                    }}
                  >
                    <GoogleLogin
                      onSuccess={(response) => {
                        if (response.credential) {
                          void handleCredential(response.credential);
                        }
                      }}
                      onError={() => setError('El inicio de sesión con Google se canceló o falló.')}
                      theme="filled_black"
                      shape="pill"
                      text="continue_with"
                      size="large"
                      width={String(googleWidth)}
                    />
                  </Box>
                </Box>
              </Box>
            ) : (
              <Alert severity="error" sx={{ width: '100%', borderRadius: 2 }}>
                Error de configuración: `VITE_GOOGLE_CLIENT_ID` no está configurado para esta
                compilación, por lo que el inicio de sesión con Google está deshabilitado. Vuelve a
                compilar con el ID de cliente para habilitar el inicio de sesión.
              </Alert>
            )}

            {isSubmitting ? (
              <Stack
                direction="row"
                spacing={1}
                role="status"
                aria-live="polite"
                sx={{ alignItems: 'center', justifyContent: 'center' }}
              >
                <CircularProgress size={16} aria-label="Iniciando sesión" />
                <Typography variant="caption" color="text.secondary">
                  Iniciando sesión…
                </Typography>
              </Stack>
            ) : null}

            {clientId ? (
              <Typography
                variant="caption"
                sx={{ px: 1, textAlign: 'center', color: 'text.secondary' }}
              >
                Usá tu cuenta de Google para entrar.
              </Typography>
            ) : null}
          </Stack>

          <Box sx={{ width: '100%', maxWidth: 400, mx: 'auto', mt: 2.5 }}>
            <Typography
              variant="caption"
              sx={{
                display: 'block',
                textAlign: 'center',
                color: 'text.secondary',
                opacity: 0.85,
              }}
            >
              ¿Problemas para entrar? Escribile al equipo del gimnasio.
            </Typography>
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
