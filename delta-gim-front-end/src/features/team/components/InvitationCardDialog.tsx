import { useEffect, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import { useTheme } from '@mui/material/styles';
import { INVITATION_CARD_SIZE, InvitationCard } from './InvitationCard';
import {
  buildWhatsAppMessage,
  invitationFileBaseName,
  whatsAppShareUrl,
} from '../invitation-message';
import type { Invitation } from '../types';

const PREVIEW_SMALL = 240;
const PREVIEW_LARGE = 320;
const SCALE_SMALL = PREVIEW_SMALL / INVITATION_CARD_SIZE;
const SCALE_LARGE = PREVIEW_LARGE / INVITATION_CARD_SIZE;
const PIXEL_RATIO = 2;

const EXPORT_ERROR = 'No se pudo generar la imagen de la tarjeta. Inténtalo de nuevo.';
const SHARE_ERROR =
  'No se pudo compartir la tarjeta. Inténtalo de nuevo o descárgala para enviarla manualmente.';

type BusyAction = 'share' | 'download' | null;

export interface InvitationCardDialogProps {
  /** Invitation to render; `null` keeps the dialog closed. */
  readonly invitation: Invitation | null;
  readonly onClose: () => void;
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

/** Convert the data URL produced by `html-to-image` into a binary blob. */
function dataUrlToBlob(dataUrl: string): Blob {
  const [header = '', payload = ''] = dataUrl.split(',');
  const mime = header.match(/^data:([^;]+)/)?.[1] ?? 'image/png';

  if (header.includes(';base64')) {
    const binary = atob(payload);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return new Blob([bytes], { type: mime });
  }

  return new Blob([decodeURIComponent(payload)], { type: mime });
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function openWhatsApp(url: string): void {
  try {
    window.open(url, '_blank', 'noopener,noreferrer');
  } catch {
    // A blocked popup is not fatal: the PNG was already downloaded.
  }
}

/**
 * Share flow for a personalized invitation. Renders the card in a scaled
 * preview, exports it with `html-to-image`, and either hands the PNG to the
 * native share sheet (mobile → WhatsApp) or downloads it and opens `wa.me`.
 */
export function InvitationCardDialog({ invitation, onClose }: InvitationCardDialogProps) {
  const theme = useTheme();
  const cardRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<BusyAction>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setBusy(null);
    setError(null);
  }, [invitation?.id]);

  if (!invitation) return null;

  const buildFile = async (node: HTMLElement): Promise<File> => {
    // Web fonts must be ready before rasterizing, otherwise the PNG falls back
    // to system fonts.
    await document.fonts?.ready;
    const dataUrl = await toPng(node, {
      cacheBust: true,
      pixelRatio: PIXEL_RATIO,
      width: INVITATION_CARD_SIZE,
      height: INVITATION_CARD_SIZE,
    });
    return new File([dataUrlToBlob(dataUrl)], `${invitationFileBaseName(invitation)}.png`, {
      type: 'image/png',
    });
  };

  const handleDownload = async () => {
    const node = cardRef.current;
    if (!node) {
      setError(EXPORT_ERROR);
      return;
    }

    setError(null);
    setBusy('download');
    try {
      const file = await buildFile(node);
      downloadBlob(file, `${invitationFileBaseName(invitation)}.png`);
    } catch {
      setError(EXPORT_ERROR);
    } finally {
      setBusy(null);
    }
  };

  const handleShare = async () => {
    const node = cardRef.current;
    if (!node) {
      setError(EXPORT_ERROR);
      return;
    }

    setError(null);
    setBusy('share');
    try {
      const file = await buildFile(node);
      const message = buildWhatsAppMessage(invitation, window.location.origin);
      const canShareFiles =
        typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });

      if (canShareFiles && typeof navigator.share === 'function') {
        await navigator.share({ files: [file], text: message });
        return;
      }

      // Desktop fallback: save the PNG and prefill the WhatsApp message.
      downloadBlob(file, `${invitationFileBaseName(invitation)}.png`);
      openWhatsApp(whatsAppShareUrl(message));
    } catch (shareError) {
      if (isAbortError(shareError)) return;
      setError(SHARE_ERROR);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open onClose={() => (busy ? undefined : onClose())} fullWidth maxWidth="xs">
      <DialogTitle>Tarjeta de invitación</DialogTitle>
      <DialogContent>
        {error ? (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        ) : null}
        <Box
          sx={{
            mx: 'auto',
            width: PREVIEW_SMALL,
            height: PREVIEW_SMALL,
            overflow: 'hidden',
            borderRadius: 3,
            border: 1,
            borderColor: 'divider',
            [theme.breakpoints.up('sm')]: {
              width: PREVIEW_LARGE,
              height: PREVIEW_LARGE,
            },
          }}
        >
          <Box
            sx={{
              width: INVITATION_CARD_SIZE,
              height: INVITATION_CARD_SIZE,
              transform: `scale(${SCALE_SMALL})`,
              transformOrigin: 'top left',
              [theme.breakpoints.up('sm')]: {
                transform: `scale(${SCALE_LARGE})`,
              },
            }}
          >
            <InvitationCard invitation={invitation} cardRef={cardRef} />
          </Box>
        </Box>
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
        <Button onClick={onClose} disabled={busy !== null}>
          Cerrar
        </Button>
        <Button onClick={() => void handleDownload()} disabled={busy !== null}>
          Descargar imagen
        </Button>
        <Button variant="contained" onClick={() => void handleShare()} disabled={busy !== null}>
          Compartir por WhatsApp
        </Button>
      </DialogActions>
    </Dialog>
  );
}
