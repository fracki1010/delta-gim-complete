import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import type { IScannerControls } from '@zxing/browser';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import type { ToastMessage } from '../../../components/ui/Toast';
import { ApiError } from '../../../lib/api-client';
import { useResolveUserByQr } from '../../users/hooks';
import type { UserSummary } from '../../users/types';
import { MemberCard } from './MemberCard';

type CameraState = 'starting' | 'active' | 'error';

const CAMERA_ERROR =
  'No pudimos acceder a la cámara. Revisa los permisos del navegador o ingresa el código manualmente.';

/** Map a failed lookup to the message reception needs to read aloud. */
function resolveErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 404 || error.code === 'USER_NOT_FOUND') {
      return 'Socio no encontrado.';
    }
    if (error.status === 400) {
      return 'Ese código no es válido.';
    }
  }
  return 'No pudimos verificar el código. Inténtalo de nuevo.';
}

export interface MemberQrScannerDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onFeedback?: (toast: ToastMessage) => void;
}

/**
 * Reception scanner: camera decode with a manual token fallback and an inline
 * member card. The decoder is imported on demand, so a member-only session
 * never downloads it.
 */
export default function MemberQrScannerDialog({
  open,
  onClose,
  onFeedback,
}: MemberQrScannerDialogProps) {
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const handlingRef = useRef(false);
  const resolveRef = useRef<(raw: string) => void>(() => {});

  const [cameraState, setCameraState] = useState<CameraState>('starting');
  const [cameraAttempt, setCameraAttempt] = useState(0);
  const [manualToken, setManualToken] = useState('');
  const [resolved, setResolved] = useState<UserSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const lookup = useResolveUserByQr();
  const feedback = onFeedback ?? (() => {});

  const resolveToken = (raw: string) => {
    const token = raw.trim();
    if (!token) return;

    setError(null);
    lookup.mutate(token, {
      onSuccess: (user) => {
        setResolved(user);
        setCameraState('active');
      },
      onError: (lookupError) => {
        handlingRef.current = false;
        setError(resolveErrorMessage(lookupError));
      },
    });
  };

  resolveRef.current = resolveToken;

  // Start the camera whenever the dialog opens or reception retries it, and
  // stop the stream as soon as a member is resolved or the dialog closes.
  useEffect(() => {
    if (!open || resolved || !videoEl) return;

    let cancelled = false;
    setCameraState('starting');

    void (async () => {
      try {
        const { BrowserQRCodeReader } = await import('@zxing/browser');
        const reader = new BrowserQRCodeReader();
        const controls = await reader.decodeFromVideoDevice(
          undefined,
          videoEl,
          (result, _error, scannerControls) => {
            if (!result || handlingRef.current) return;
            handlingRef.current = true;
            scannerControls.stop();
            resolveRef.current(result.getText());
          },
        );

        if (cancelled) {
          controls.stop();
          return;
        }

        controlsRef.current = controls;
        setCameraState('active');
      } catch {
        if (!cancelled) setCameraState('error');
      }
    })();

    return () => {
      cancelled = true;
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
  }, [open, resolved, cameraAttempt, videoEl]);

  // Reset the flow each time reception reopens the dialog.
  useEffect(() => {
    if (!open) return;
    setManualToken('');
    setResolved(null);
    setError(null);
    setCameraAttempt(0);
    handlingRef.current = false;
    lookup.reset();
    // Reset only on open transitions; the mutation object changes every render.
  }, [open]);

  const handleManualSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    resolveToken(manualToken);
  };

  const handleScanAnother = () => {
    setResolved(null);
    setManualToken('');
    setError(null);
    handlingRef.current = false;
    lookup.reset();
    setCameraAttempt((attempt) => attempt + 1);
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Escanear QR</DialogTitle>
      <DialogContent>
        {resolved ? (
          <Stack spacing={2} sx={{ py: 1 }}>
            <Alert severity="success">Socio identificado.</Alert>
            <MemberCard user={resolved} featured onFeedback={feedback} />
          </Stack>
        ) : (
          <Stack spacing={2}>
            <Box
              sx={{
                position: 'relative',
                borderRadius: 3,
                overflow: 'hidden',
                bgcolor: '#000',
                aspectRatio: '4 / 3',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <Box
                component="video"
                ref={setVideoEl}
                autoPlay
                muted
                playsInline
                aria-label="Vista de la cámara"
                sx={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
              {cameraState === 'starting' ? (
                <Stack
                  role="status"
                  spacing={1}
                  sx={{
                    position: 'absolute',
                    alignItems: 'center',
                    color: '#fff',
                    textAlign: 'center',
                    px: 2,
                  }}
                >
                  <CircularProgress size={26} sx={{ color: '#fff' }} />
                  <Typography variant="body2">Encendiendo cámara…</Typography>
                </Stack>
              ) : null}
            </Box>

            {cameraState === 'error' ? (
              <Alert
                severity="warning"
                action={
                  <Button
                    color="inherit"
                    size="small"
                    onClick={() => setCameraAttempt((attempt) => attempt + 1)}
                  >
                    Reintentar
                  </Button>
                }
              >
                {CAMERA_ERROR}
              </Alert>
            ) : (
              <Typography variant="body2" color="text.secondary">
                Apunta la cámara al QR del socio.
              </Typography>
            )}

            <Box component="form" onSubmit={handleManualSubmit}>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                <TextField
                  label="Código del socio"
                  placeholder="Pega el código manual"
                  size="small"
                  fullWidth
                  value={manualToken}
                  onChange={(event) => setManualToken(event.target.value)}
                  error={error !== null}
                  slotProps={{
                    input: {
                      startAdornment: (
                        <Box sx={{ display: 'flex', mr: 1, color: 'text.secondary' }}>
                          <MaterialSymbol name="keyboard" size={18} />
                        </Box>
                      ),
                    },
                  }}
                />
                <Button
                  type="submit"
                  variant="contained"
                  disabled={manualToken.trim().length === 0 || lookup.isPending}
                  sx={{ minHeight: 40, flexShrink: 0 }}
                >
                  {lookup.isPending ? 'Buscando…' : 'Buscar'}
                </Button>
              </Stack>
              {error ? (
                <Alert severity="error" role="alert" sx={{ mt: 1.5 }}>
                  {error}
                </Alert>
              ) : null}
            </Box>
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ justifyContent: 'space-between', px: 3, pb: 2 }}>
        {resolved ? <Button onClick={handleScanAnother}>Escanear otro</Button> : <span />}
        <Button onClick={onClose}>Cerrar</Button>
      </DialogActions>
    </Dialog>
  );
}
