import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import FormControlLabel from '@mui/material/FormControlLabel';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { formatExpiryDate } from '../invitation-message';
import {
  useCreateRegistrationToken,
  useRegistrationInvites,
  useRevokeRegistrationInvite,
} from '../hooks';
import type { InvitableRole, RegistrationInvite, RegistrationToken } from '../types';

/** White plate behind the code keeps the quiet zone intact on the dark theme. */
const QR_PLATE = '#ffffff';
const QR_DARK = '#0c0e11';

/** Roles an admin can hand out through a shareable link, in display order. */
const ROLE_OPTIONS: readonly { value: InvitableRole; label: string }[] = [
  { value: 'member', label: 'Socio' },
  { value: 'coach', label: 'Coach' },
  { value: 'reception', label: 'Recepción' },
  { value: 'admin', label: 'Admin' },
];

const ROLE_LABELS: Record<InvitableRole, string> = {
  member: 'Socio',
  coach: 'Coach',
  reception: 'Recepción',
  admin: 'Admin',
};

/** Allowed lifetimes; the backend caps tokens at 30 days. */
const EXPIRY_OPTIONS = [1, 7, 14, 30] as const;
const DEFAULT_EXPIRY_DAYS = 7;

type CopyState = 'idle' | 'copied' | 'error';

function dayLabel(days: number): string {
  return days === 1 ? '1 día' : `${days} días`;
}

function inviteExpiryText(invite: RegistrationInvite): string {
  if (!invite.expiresAt) return 'Nunca vence';
  return `Vence el ${formatExpiryDate(invite.expiresAt)}`;
}

export interface RegistrationShareSheetProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

/**
 * Shareable role-registration entry point. An admin picks a role and lifetime,
 * mints a signed token, and shares a link (`/login?reg=<token>`) as a QR or
 * text. Scanning it signs the person in with Google and applies that role. The
 * encoder is imported on demand to keep `qrcode` out of the staff route chunk.
 */
export default function RegistrationShareSheet({ open, onClose }: RegistrationShareSheetProps) {
  const theme = useTheme();
  const [origin, setOrigin] = useState('');
  const [role, setRole] = useState<InvitableRole>('member');
  const [expiresInDays, setExpiresInDays] = useState<number>(DEFAULT_EXPIRY_DAYS);
  const [permanent, setPermanent] = useState(false);
  const [result, setResult] = useState<RegistrationToken | null>(null);
  const [image, setImage] = useState<string | null>(null);
  const [renderError, setRenderError] = useState(false);
  const [copyState, setCopyState] = useState<CopyState>('idle');

  const generate = useCreateRegistrationToken();
  const invitesQuery = useRegistrationInvites(open);
  const revoke = useRevokeRegistrationInvite();
  const activeInvites = (invitesQuery.data ?? []).filter((invite) => invite.active);

  const registrationUrl =
    result && origin ? `${origin}/login?reg=${encodeURIComponent(result.token)}` : '';

  useEffect(() => {
    setOrigin(typeof window === 'undefined' ? '' : window.location.origin);
  }, []);

  useEffect(() => {
    if (!registrationUrl) {
      setImage(null);
      return;
    }

    let cancelled = false;
    setImage(null);
    setRenderError(false);

    void import('qrcode')
      .then((qrcode) =>
        qrcode.toDataURL(registrationUrl, {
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
  }, [registrationUrl]);

  useEffect(() => {
    if (!open) {
      setResult(null);
      setCopyState('idle');
      generate.reset();
    }
    // Reset only when the sheet closes; the mutation object is recreated each
    // render and must stay out of the dependency list.
  }, [open]);

  const handleRoleChange = (next: InvitableRole) => {
    setRole(next);
    // The role is baked into the token, so changing it invalidates the old link.
    setResult(null);
    setCopyState('idle');
    generate.reset();
  };

  const handleExpiryChange = (next: number) => {
    setExpiresInDays(next);
    setResult(null);
    setCopyState('idle');
    generate.reset();
  };

  const handlePermanentChange = (next: boolean) => {
    setPermanent(next);
    // Permanent links are members-only, and the role is baked into the token.
    if (next) setRole('member');
    setResult(null);
    setCopyState('idle');
    generate.reset();
  };

  const handleGenerate = async () => {
    setCopyState('idle');
    try {
      const token = permanent
        ? await generate.mutateAsync({ role: 'member', permanent: true })
        : await generate.mutateAsync({ role, expiresInDays });
      setResult(token);
    } catch {
      // The error is rendered from the mutation state below.
    }
  };

  const handleCopy = async () => {
    try {
      if (!navigator.clipboard?.writeText || !registrationUrl) {
        throw new Error('Clipboard unavailable');
      }
      await navigator.clipboard.writeText(registrationUrl);
      setCopyState('copied');
    } catch {
      setCopyState('error');
    }
  };

  const errorMessage =
    generate.error instanceof Error && generate.error.message
      ? generate.error.message
      : 'No pudimos generar el enlace. Intentá de nuevo.';
  const resultRoleLabel = result ? ROLE_LABELS[result.role] : '';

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
      <Stack spacing={2}>
        <Typography variant="body2" color="text.secondary">
          Elegí el rol y generá un enlace para que la persona se registre con Google.
        </Typography>

        <FormControlLabel
          control={
            <Switch
              checked={permanent}
              onChange={(event) => handlePermanentChange(event.target.checked)}
            />
          }
          label="Nunca vence (solo socios)"
          sx={{ m: 0, minHeight: 44 }}
        />

        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
          <TextField
            select
            label="Rol"
            value={permanent ? 'member' : role}
            onChange={(event) => handleRoleChange(event.target.value as InvitableRole)}
            disabled={permanent}
            fullWidth
            size="small"
          >
            {ROLE_OPTIONS.map((option) => (
              <MenuItem key={option.value} value={option.value}>
                {option.label}
              </MenuItem>
            ))}
          </TextField>

          {permanent ? null : (
            <TextField
              select
              label="Vigencia"
              value={expiresInDays}
              onChange={(event) => handleExpiryChange(Number(event.target.value))}
              fullWidth
              size="small"
            >
              {EXPIRY_OPTIONS.map((days) => (
                <MenuItem key={days} value={days}>
                  {dayLabel(days)}
                </MenuItem>
              ))}
            </TextField>
          )}
        </Stack>

        <Button
          variant="contained"
          onClick={() => void handleGenerate()}
          disabled={generate.isPending}
          startIcon={
            generate.isPending ? <CircularProgress size={16} color="inherit" /> : undefined
          }
        >
          {generate.isPending ? 'Generando…' : 'Generar enlace'}
        </Button>

        {generate.isError ? (
          <Alert severity="error" sx={{ width: '100%' }}>
            {errorMessage}
          </Alert>
        ) : null}

        {result ? (
          <Box
            component="section"
            aria-label={`Enlace de registro para ${resultRoleLabel}`}
            sx={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 2,
              textAlign: 'center',
              pt: 0.5,
            }}
          >
            <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700 }}>
              Enlace para registrarse como {resultRoleLabel}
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
                {registrationUrl}
              </Typography>
            </Box>

            <Button variant="contained" onClick={() => void handleCopy()}>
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
              {result.expiresAt
                ? `El enlace vence el ${formatExpiryDate(result.expiresAt)}.`
                : 'Nunca vence. Compartilo cuando quieras.'}
            </Typography>
          </Box>
        ) : (
          <Typography variant="caption" color="text.secondary" sx={{ textAlign: 'center' }}>
            {permanent
              ? 'El enlace no vence y es solo para socios.'
              : 'El enlace se puede compartir por QR o como texto. Dura hasta 30 días.'}
          </Typography>
        )}

        {activeInvites.length > 0 ? (
          <Box component="section" aria-label="Enlaces activos" sx={{ pt: 1 }}>
            <Typography variant="subtitle2" component="h3" sx={{ fontWeight: 700, mb: 1 }}>
              Enlaces activos
            </Typography>
            <Stack component="ul" spacing={1} sx={{ listStyle: 'none', m: 0, p: 0 }}>
              {activeInvites.map((invite) => (
                <Box
                  component="li"
                  key={invite.id}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 1,
                    border: 1,
                    borderColor: 'divider',
                    borderRadius: 2,
                    px: 1.5,
                    py: 1,
                  }}
                >
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                      {ROLE_LABELS[invite.role]}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" component="p">
                      {inviteExpiryText(invite)}
                      {invite.uses > 0 ? ` · ${invite.uses} uso(s)` : ''}
                    </Typography>
                  </Box>
                  <Button
                    size="small"
                    color="error"
                    disabled={revoke.isPending}
                    onClick={() => revoke.mutate(invite.id)}
                  >
                    Revocar
                  </Button>
                </Box>
              ))}
            </Stack>

            {revoke.isError ? (
              <Alert severity="error" sx={{ width: '100%', mt: 1 }}>
                {revoke.error instanceof Error && revoke.error.message
                  ? revoke.error.message
                  : 'No pudimos revocar el enlace.'}
              </Alert>
            ) : null}
          </Box>
        ) : null}
      </Stack>
    </BottomSheet>
  );
}
