import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import FormControlLabel from '@mui/material/FormControlLabel';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { describeMutationError, type ToastMessage } from '../../../components/ui/Toast';
import { roleLabel } from '../../auth/roles';
import { usePayMembership, useUpdateMedical } from '../../users/hooks';
import type { MembershipState, MedicalState, UserSummary } from '../../users/types';
import { FormDialog } from './FormDialog';
import { StatusChip, type StatusTone } from './StatusChip';

const MEMBERSHIP_META: Record<
  MembershipState['status'],
  { readonly label: string; readonly tone: StatusTone }
> = {
  none: { label: 'Sin cuota', tone: 'default' },
  active: { label: 'Al día', tone: 'success' },
  expired: { label: 'Vencida', tone: 'error' },
};

const MEDICAL_META: Record<
  MedicalState['status'],
  { readonly label: string; readonly tone: StatusTone }
> = {
  none: { label: 'Sin apto', tone: 'default' },
  valid: { label: 'Vigente', tone: 'success' },
  expired: { label: 'Vencido', tone: 'error' },
};

const EXPIRY_FORMAT = new Intl.DateTimeFormat('es-AR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Calendar date plus a one-day grace so the certificate covers the whole day. */
function medicalExpiryIso(date: string): string {
  return `${date}T23:59:59.999Z`;
}

/** `YYYY-MM-DD` slice for a native date input; ISO strings are UTC-based. */
function toDateInputValue(iso: string | null): string {
  return iso ? iso.slice(0, 10) : '';
}

function initialOf(name: string): string {
  return name.trim().charAt(0).toUpperCase() || '?';
}

interface MemberStatusRowProps {
  readonly label: string;
  readonly chipLabel: string;
  readonly tone: StatusTone;
  readonly detail: string | null;
  readonly action: ReactNode;
}

/** One compact profile line: label, derived status and the desk action. */
function MemberStatusRow({ label, chipLabel, tone, detail, action }: MemberStatusRowProps) {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5 }}>
      <Typography variant="caption" color="text.secondary" sx={{ minWidth: 76, fontWeight: 600 }}>
        {label}
      </Typography>
      <StatusChip label={chipLabel} tone={tone} />
      {detail ? (
        <Typography variant="caption" color="text.secondary">
          {detail}
        </Typography>
      ) : null}
      <Box sx={{ flexGrow: 1 }} />
      {action}
    </Stack>
  );
}

interface MedicalDialogProps {
  readonly open: boolean;
  readonly expiresAt: string | null;
  readonly isSaving: boolean;
  readonly error: string | null;
  readonly onClose: () => void;
  readonly onSave: (expiresAt: string | null) => void;
}

/** Date picker plus a shortcut to clear the certificate. */
function MedicalDialog({ open, expiresAt, isSaving, error, onClose, onSave }: MedicalDialogProps) {
  const [date, setDate] = useState(() => toDateInputValue(expiresAt));
  const [noMedical, setNoMedical] = useState(expiresAt === null);

  useEffect(() => {
    if (!open) return;
    setDate(toDateInputValue(expiresAt));
    setNoMedical(expiresAt === null);
  }, [open, expiresAt]);

  return (
    <FormDialog
      open={open}
      title="Actualizar apto médico"
      submitLabel={isSaving ? 'Guardando…' : 'Guardar'}
      isSubmitting={isSaving}
      error={error}
      onClose={onClose}
      onSubmit={() => onSave(noMedical ? null : medicalExpiryIso(date))}
    >
      <Stack spacing={1.5} sx={{ pt: 1 }}>
        <TextField
          label="Vence"
          type="date"
          size="small"
          fullWidth
          required={!noMedical}
          disabled={noMedical}
          value={date}
          onChange={(event) => setDate(event.target.value)}
          slotProps={{ inputLabel: { shrink: true } }}
        />
        <FormControlLabel
          control={
            <Checkbox
              checked={noMedical}
              onChange={(event) => setNoMedical(event.target.checked)}
            />
          }
          label="Sin apto"
        />
      </Stack>
    </FormDialog>
  );
}

export interface MemberCardProps {
  readonly user: UserSummary;
  readonly featured?: boolean;
  readonly onFeedback: (toast: ToastMessage) => void;
}

/** Directory result: identity, fee and certificate state plus desk actions. */
export function MemberCard({ user, featured = false, onFeedback }: MemberCardProps) {
  const theme = useTheme();
  const { color } = theme.tokens;
  const active = user.status === 'active';
  const pay = usePayMembership();
  const medical = useUpdateMedical();
  const [medicalOpen, setMedicalOpen] = useState(false);

  const membershipMeta = MEMBERSHIP_META[user.membership.status];
  const medicalMeta = MEDICAL_META[user.medical.status];
  const membershipDetail = user.membership.dueDate
    ? `vence ${EXPIRY_FORMAT.format(new Date(user.membership.dueDate))}`
    : null;
  const medicalDetail = user.medical.expiresAt
    ? `vence ${EXPIRY_FORMAT.format(new Date(user.medical.expiresAt))}`
    : null;

  const handlePay = () => {
    pay.mutate(user.id, {
      onSuccess: () => onFeedback({ message: 'Cuota registrada.', severity: 'success' }),
      onError: (error) => onFeedback({ message: describeMutationError(error), severity: 'error' }),
    });
  };

  const openMedical = () => {
    medical.reset();
    setMedicalOpen(true);
  };

  const saveMedical = (expiresAt: string | null) => {
    medical.mutate(
      { id: user.id, expiresAt },
      {
        onSuccess: () => {
          setMedicalOpen(false);
          onFeedback({ message: 'Apto médico actualizado.', severity: 'success' });
        },
      },
    );
  };

  return (
    <>
      <Card
        sx={{
          background: featured
            ? `linear-gradient(140deg, ${alpha(color.primaryContainer, 0.2)}, ${alpha(
                color.surfaceContainerLow,
                0.96,
              )} 68%)`
            : color.surfaceContainerLow,
          borderColor: featured ? alpha(color.primaryContainer, 0.55) : color.outlineVariant,
        }}
      >
        <CardContent sx={{ p: 1.75, '&:last-child': { pb: 1.75 } }}>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
            <Avatar
              aria-hidden
              sx={{
                width: 44,
                height: 44,
                fontSize: 17,
                fontWeight: 700,
                color: color.primaryContainer,
                bgcolor: alpha(color.primaryContainer, 0.14),
                border: `1px solid ${alpha(color.primaryContainer, 0.35)}`,
              }}
            >
              {initialOf(user.name)}
            </Avatar>
            <Box sx={{ minWidth: 0, flexGrow: 1 }}>
              <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', minWidth: 0 }}>
                <Typography variant="subtitle1" noWrap sx={{ fontWeight: 700, lineHeight: 1.3 }}>
                  {user.name}
                </Typography>
                <Chip
                  size="small"
                  variant="outlined"
                  label={user.memberNumber != null ? `#${user.memberNumber}` : '—'}
                  sx={{ flexShrink: 0, fontWeight: 700 }}
                />
              </Stack>
              <Typography variant="caption" color="text.secondary" noWrap component="p">
                {user.email}
              </Typography>
              <Stack direction="row" spacing={0.5} sx={{ flexWrap: 'wrap', rowGap: 0.5, mt: 0.75 }}>
                {user.roles.map((role) => (
                  <Chip key={role} size="small" variant="outlined" label={roleLabel(role)} />
                ))}
                <StatusChip
                  label={active ? 'Activo' : 'Deshabilitado'}
                  tone={active ? 'success' : 'default'}
                />
              </Stack>
            </Box>
          </Stack>

          <Divider sx={{ my: 1.25 }} />

          <Stack spacing={0.75}>
            <MemberStatusRow
              label="Cuota"
              chipLabel={membershipMeta.label}
              tone={membershipMeta.tone}
              detail={membershipDetail}
              action={
                <Button
                  size="small"
                  variant="outlined"
                  disabled={pay.isPending}
                  onClick={handlePay}
                  startIcon={<MaterialSymbol name="payments" size={16} />}
                  sx={{ minHeight: 36 }}
                >
                  {pay.isPending ? 'Registrando…' : 'Marcar cuota pagada'}
                </Button>
              }
            />
            <MemberStatusRow
              label="Apto médico"
              chipLabel={medicalMeta.label}
              tone={medicalMeta.tone}
              detail={medicalDetail}
              action={
                <Button
                  size="small"
                  variant="outlined"
                  onClick={openMedical}
                  startIcon={<MaterialSymbol name="medical_services" size={16} />}
                  sx={{ minHeight: 36 }}
                >
                  Actualizar apto
                </Button>
              }
            />
          </Stack>
        </CardContent>
      </Card>

      <MedicalDialog
        open={medicalOpen}
        expiresAt={user.medical.expiresAt}
        isSaving={medical.isPending}
        error={medical.isError ? describeMutationError(medical.error) : null}
        onClose={() => setMedicalOpen(false)}
        onSave={saveMedical}
      />
    </>
  );
}
