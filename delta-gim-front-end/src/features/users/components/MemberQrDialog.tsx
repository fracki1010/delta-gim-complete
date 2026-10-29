import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { useAuth } from '../../auth/hooks';
import { useMyQr, useRotateMyQr } from '../hooks';
import { describeMutationError } from '../../../components/ui/Toast';

/** White plate behind the code keeps the quiet zone intact on the dark theme. */
const QR_PLATE = '#ffffff';
const QR_DARK = '#0c0e11';

export interface MemberQrDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

/**
 * The member's personal QR identity. The encoder is imported on demand so the
 * `qrcode` dependency stays out of the member shell and route chunks.
 */
export default function MemberQrDialog({ open, onClose }: MemberQrDialogProps) {
  const theme = useTheme();
  const { user } = useAuth();
  const qrQuery = useMyQr(open);
  const rotate = useRotateMyQr();
  const [image, setImage] = useState<string | null>(null);
  const [renderError, setRenderError] = useState(false);
  const [confirmRotate, setConfirmRotate] = useState(false);

  const token = qrQuery.data ?? null;

  useEffect(() => {
    if (!open || !token) {
      setImage(null);
      return;
    }

    let cancelled = false;
    setImage(null);
    setRenderError(false);

    void import('qrcode')
      .then((qrcode) =>
        qrcode.toDataURL(token, {
          errorCorrectionLevel: 'M',
          margin: 2,
          width: 384,
          color: { dark: QR_DARK, light: QR_PLATE },
        }),
      )
      .then((dataUrl) => {
        if (!cancelled) setImage(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setRenderError(true);
      });

    return () => {
      cancelled = true;
    };
  }, [open, token]);

  const handleRotate = () => {
    rotate.mutate(undefined, {
      onSuccess: () => setConfirmRotate(false),
    });
  };

  return (
    <>
      <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
        <DialogTitle>Mi QR</DialogTitle>
        <DialogContent>
          {qrQuery.isPending ? (
            <Stack role="status" spacing={1.5} sx={{ py: 5, alignItems: 'center' }}>
              <CircularProgress size={28} />
              <Typography variant="body2" color="text.secondary">
                Generando tu código…
              </Typography>
            </Stack>
          ) : qrQuery.isError ? (
            <Stack spacing={2} sx={{ py: 2 }}>
              <Alert severity="error">No pudimos cargar tu código QR. Inténtalo de nuevo.</Alert>
              <Button variant="outlined" onClick={() => void qrQuery.refetch()}>
                Reintentar
              </Button>
            </Stack>
          ) : (
            <Stack spacing={2} sx={{ alignItems: 'center', textAlign: 'center' }}>
              <Box
                data-testid="member-qr-plate"
                sx={{
                  width: '100%',
                  maxWidth: 288,
                  aspectRatio: '1 / 1',
                  borderRadius: 4,
                  bgcolor: QR_PLATE,
                  p: 2,
                  display: 'grid',
                  placeItems: 'center',
                  boxShadow: `0 0 0 1px ${alpha(theme.tokens.color.outlineVariant, 0.6)}`,
                }}
              >
                {renderError ? (
                  <Typography variant="body2" sx={{ color: QR_DARK, px: 2 }}>
                    No pudimos generar la imagen. Usa el código de respaldo.
                  </Typography>
                ) : image ? (
                  <Box
                    component="img"
                    src={image}
                    alt={`Código QR de ${user?.displayName ?? 'socio'}`}
                    sx={{ width: '100%', height: '100%', display: 'block' }}
                  />
                ) : (
                  <CircularProgress size={28} sx={{ color: QR_DARK }} />
                )}
              </Box>

              <Box>
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{ alignItems: 'baseline', justifyContent: 'center' }}
                >
                  <Typography variant="subtitle1" component="p" sx={{ fontWeight: 700 }}>
                    {user?.displayName ?? 'Socio'}
                  </Typography>
                  {user?.memberNumber != null ? (
                    <Typography variant="body2" color="text.secondary" component="p">
                      #{user.memberNumber}
                    </Typography>
                  ) : null}
                </Stack>
                <Typography variant="body2" color="text.secondary">
                  Muéstralo en recepción para identificarte.
                </Typography>
              </Box>

              {token ? (
                <Box
                  sx={{
                    width: '100%',
                    borderRadius: 2,
                    border: 1,
                    borderColor: 'divider',
                    bgcolor: alpha(theme.tokens.color.surfaceContainerHigh, 0.5),
                    px: 1.5,
                    py: 1,
                  }}
                >
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    component="p"
                    sx={{ mb: 0.25 }}
                  >
                    Código de respaldo
                  </Typography>
                  <Typography
                    variant="caption"
                    component="p"
                    sx={{
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                      wordBreak: 'break-all',
                      userSelect: 'text',
                    }}
                  >
                    {token}
                  </Typography>
                </Box>
              ) : null}
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ justifyContent: 'space-between', px: 3, pb: 2 }}>
          <Button
            onClick={() => setConfirmRotate(true)}
            disabled={!token || qrQuery.isError || rotate.isPending}
          >
            Rotar código
          </Button>
          <Button onClick={onClose}>Listo</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={confirmRotate} onClose={() => setConfirmRotate(false)} fullWidth maxWidth="xs">
        <DialogTitle>¿Rotar tu código?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mb: rotate.isError ? 2 : 0 }}>
            Tu código actual dejará de funcionar. Recepción deberá escanear el nuevo.
          </Typography>
          {rotate.isError ? (
            <Alert severity="error">{describeMutationError(rotate.error)}</Alert>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmRotate(false)} disabled={rotate.isPending}>
            Cancelar
          </Button>
          <Button variant="contained" onClick={handleRotate} disabled={rotate.isPending}>
            {rotate.isPending ? 'Rotando…' : 'Sí, rotar'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
