import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { BottomSheet } from '../../../components/ui/BottomSheet';

/** White plate behind the code keeps the quiet zone intact on the dark theme. */
const QR_PLATE = '#ffffff';
const QR_DARK = '#0c0e11';

type CopyState = 'idle' | 'copied' | 'error';

export interface RegistrationShareSheetProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

/**
 * Shareable self-registration entry point. Shows a QR for the app URL so a
 * person can scan it, sign in with Google, and join the gym automatically. The
 * encoder is imported on demand to keep `qrcode` out of the staff route chunk.
 */
export default function RegistrationShareSheet({ open, onClose }: RegistrationShareSheetProps) {
  const theme = useTheme();
  const [origin, setOrigin] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [renderError, setRenderError] = useState(false);
  const [copyState, setCopyState] = useState<CopyState>('idle');

  useEffect(() => {
    setOrigin(typeof window === 'undefined' ? '' : window.location.origin);
  }, []);

  useEffect(() => {
    if (!open || !origin) {
      setImage(null);
      return;
    }

    let cancelled = false;
    setImage(null);
    setRenderError(false);

    void import('qrcode')
      .then((qrcode) =>
        qrcode.toDataURL(origin, {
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
  }, [open, origin]);

  useEffect(() => {
    if (!open) setCopyState('idle');
  }, [open]);

  const handleCopy = async () => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard unavailable');
      }
      await navigator.clipboard.writeText(origin);
      setCopyState('copied');
    } catch {
      setCopyState('error');
    }
  };

  return (
    <BottomSheet
      open={open}
      title="Compartir registro"
      onClose={onClose}
      footer={
        <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button onClick={onClose}>Listo</Button>
        </Box>
      }
    >
      <Stack spacing={2} sx={{ alignItems: 'center', textAlign: 'center' }}>
        <Typography variant="body2" color="text.secondary">
          Escaneá y entrá con Google para registrarte.
        </Typography>

        <Box
          data-testid="registration-qr-plate"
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
              No pudimos generar la imagen. Copiá el link y compartilo.
            </Typography>
          ) : image ? (
            <Box
              component="img"
              src={image}
              alt="Código QR para registrarte"
              sx={{ width: '100%', height: '100%', display: 'block' }}
            />
          ) : (
            <CircularProgress size={28} sx={{ color: QR_DARK }} />
          )}
        </Box>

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
            component="p"
            sx={{
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              wordBreak: 'break-all',
              userSelect: 'text',
            }}
          >
            {origin}
          </Typography>
        </Box>

        <Button variant="contained" onClick={() => void handleCopy()} disabled={!origin}>
          {copyState === 'copied' ? 'Link copiado' : 'Copiar link'}
        </Button>

        {copyState === 'copied' ? (
          <Alert severity="success" sx={{ width: '100%' }}>
            Link copiado. Compartilo con quien quieras sumar.
          </Alert>
        ) : copyState === 'error' ? (
          <Alert severity="error" sx={{ width: '100%' }}>
            No pudimos copiar el link. Copialo manualmente desde el texto.
          </Alert>
        ) : null}

        <Typography variant="caption" color="text.secondary">
          El personal invitado conserva el rol y la sede de su invitación.
        </Typography>
      </Stack>
    </BottomSheet>
  );
}
