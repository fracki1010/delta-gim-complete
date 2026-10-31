import { useState } from 'react';
import type { ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { useNavigate, useParams } from 'react-router';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { Toast, describeMutationError, type ToastMessage } from '../../../components/ui/Toast';
import { formatCalendarDate, formatCurrency, formatMonthPeriod } from '../../../lib/format';
import { useAuth } from '../../auth/hooks';
import { hasAnyRole, roleLabel } from '../../auth/roles';
import { CreditHistory } from '../../passes/components/CreditHistory';
import { PassList } from '../../passes/components/PassList';
import { useGrantPass, useUserPassHistory, useUserPasses } from '../../passes/hooks';
import { PASS_TYPE_LABELS } from '../../passes/lib/format';
import type { PassType } from '../../passes/types';
import { useSettings } from '../../settings/hooks';
import { MemberAvatar } from '../../users/components/MemberAvatar';
import { usePayMembership, useUpdateMedical, useUser, useUserPayments } from '../../users/hooks';
import type { FeePayment, UserSummary } from '../../users/types';
import { BookMemberSessionDialog } from '../components/BookMemberSessionDialog';
import { FormDialog } from '../components/FormDialog';
import { MEDICAL_STATUS_META, MEMBERSHIP_STATUS_META } from '../components/memberStatus';
import { QueryStateBoundary } from '../components/QueryStateBoundary';
import { StatusChip, type StatusTone } from '../components/StatusChip';

const MAX_CREDITS = 1000;
const DEFAULT_GRANT_DAYS = 30;

/** Memberships are real now, so credits never grant the old `membership` type. */
const GRANTABLE_PASS_TYPES: readonly PassType[] = ['single', 'pack'];

const STATUS_LABELS: Record<UserSummary['status'], string> = {
  active: 'Activo',
  pending: 'Pendiente',
  disabled: 'Deshabilitado',
};

const STATUS_TONES: Record<UserSummary['status'], StatusTone> = {
  active: 'success',
  pending: 'warning',
  disabled: 'default',
};

/** `YYYY-MM-DD` slice for a native date input; ISO strings are UTC-based. */
function toDateInputValue(iso: string | null): string {
  return iso ? iso.slice(0, 10) : '';
}

/** Calendar date plus a one-day grace so the certificate covers the whole day. */
function medicalExpiryIso(date: string): string {
  return `${date}T23:59:59.999Z`;
}

/** Instant `days` from now; the grant API requires an explicit timezone. */
function grantExpiryIso(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

interface SectionCardProps {
  readonly title: string;
  readonly icon: string;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}

/** Shared section shell: quiet surface, titled header and one clear action. */
function SectionCard({ title, icon, action, children }: SectionCardProps) {
  return (
    <Card
      component="section"
      aria-label={title}
      sx={{ p: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}
    >
      <Stack
        direction="row"
        spacing={1}
        sx={{ alignItems: 'center', justifyContent: 'space-between' }}
      >
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
          <MaterialSymbol name={icon} size={20} />
          <Typography variant="h6" component="h2" noWrap>
            {title}
          </Typography>
        </Stack>
        {action}
      </Stack>
      {children}
    </Card>
  );
}

interface PaymentRowProps {
  readonly payment: FeePayment;
}

/** One fee payment: amount leads, the covered period and note follow. */
function PaymentRow({ payment }: PaymentRowProps) {
  const theme = useTheme();

  return (
    <Paper
      component="li"
      elevation={0}
      sx={{
        p: 1.5,
        borderRadius: 2,
        border: 1,
        borderColor: 'divider',
        bgcolor: theme.tokens.color.surfaceContainerLow,
      }}
    >
      <Stack
        direction="row"
        spacing={1}
        sx={{ alignItems: 'baseline', justifyContent: 'space-between' }}
      >
        <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
          {formatCurrency(payment.amount)}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {formatCalendarDate(payment.paidAt)}
        </Typography>
      </Stack>
      <Typography variant="caption" color="text.secondary" component="p">
        Periodo {formatMonthPeriod(payment.period)}
      </Typography>
      {payment.note ? (
        <Typography variant="caption" color="text.secondary" component="p">
          {payment.note}
        </Typography>
      ) : null}
    </Paper>
  );
}

/**
 * Staff member profile. It is the single place where the desk records a fee,
 * updates the medical certificate and sells credits; it then shows the pass
 * ledger, the credit timeline and the fee history for the same member.
 */
export function MemberDetailPage() {
  const theme = useTheme();
  const { color } = theme.tokens;
  const navigate = useNavigate();
  const { roles } = useAuth();
  const { userId } = useParams<{ userId: string }>();
  const memberId = userId ?? null;
  // The route already restricts the screen; the action stays explicit so a
  // coach-only actor never sees a desk-only booking shortcut.
  const canBookMember = hasAnyRole(roles, ['reception', 'admin']);

  const userQuery = useUser(memberId);
  const passesQuery = useUserPasses(memberId);
  const historyQuery = useUserPassHistory(memberId);
  const paymentsQuery = useUserPayments(memberId);
  const settingsQuery = useSettings();
  const payMutation = usePayMembership();
  const medicalMutation = useUpdateMedical();
  const grantMutation = useGrantPass();

  const [payOpen, setPayOpen] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payNote, setPayNote] = useState('');
  const [payError, setPayError] = useState<string | null>(null);

  const [medicalOpen, setMedicalOpen] = useState(false);
  const [medicalDate, setMedicalDate] = useState('');
  const [medicalNone, setMedicalNone] = useState(true);
  const [medicalError, setMedicalError] = useState<string | null>(null);

  const [bookOpen, setBookOpen] = useState(false);

  const [grantOpen, setGrantOpen] = useState(false);
  const [grantPackage, setGrantPackage] = useState('custom');
  const [grantCredits, setGrantCredits] = useState('1');
  const [grantDays, setGrantDays] = useState(String(DEFAULT_GRANT_DAYS));
  const [grantType, setGrantType] = useState<PassType>('pack');
  const [grantError, setGrantError] = useState<string | null>(null);

  const [toast, setToast] = useState<ToastMessage | null>(null);

  const user = userQuery.data;
  const passes = passesQuery.data?.passes ?? [];
  const passesSummary = passesQuery.data?.summary;
  const history = historyQuery.data ?? [];
  const payments = paymentsQuery.data ?? [];
  const cuotaPrice = settingsQuery.data?.cuotaPrice ?? null;
  const creditPackages = settingsQuery.data?.creditPackages ?? [];

  const selectedPackage =
    grantPackage === 'custom' ? null : (creditPackages[Number(grantPackage)] ?? null);

  const payAmountValue = Number(payAmount);
  const payAmountValid =
    payAmount.trim().length > 0 && Number.isFinite(payAmountValue) && payAmountValue >= 0;

  const grantCreditsValue = Number(grantCredits);
  const grantCreditsValid =
    Number.isInteger(grantCreditsValue) &&
    grantCreditsValue >= 1 &&
    grantCreditsValue <= MAX_CREDITS;

  const grantDaysValue = Number(grantDays);
  const grantDaysValid = Number.isInteger(grantDaysValue) && grantDaysValue >= 1;

  const openPay = () => {
    // Pre-fill the configured cuota price; the operator may still override it.
    setPayAmount(cuotaPrice === null ? '' : String(cuotaPrice));
    setPayNote('');
    setPayError(null);
    setPayOpen(true);
  };

  const submitPay = () => {
    if (!memberId || !payAmountValid) {
      return;
    }

    const note = payNote.trim();
    payMutation.mutate(
      {
        id: memberId,
        input: { amount: payAmountValue, ...(note ? { note } : {}) },
      },
      {
        onSuccess: () => {
          setPayOpen(false);
          setToast({ severity: 'success', message: 'Pago de cuota registrado.' });
        },
        onError: (error) => setPayError(describeMutationError(error)),
      },
    );
  };

  const openMedical = () => {
    setMedicalDate(toDateInputValue(user?.medical.expiresAt ?? null));
    setMedicalNone(!user?.medical.expiresAt);
    setMedicalError(null);
    setMedicalOpen(true);
  };

  const submitMedical = () => {
    if (!memberId || (!medicalNone && medicalDate.trim().length === 0)) {
      return;
    }

    medicalMutation.mutate(
      { id: memberId, expiresAt: medicalNone ? null : medicalExpiryIso(medicalDate) },
      {
        onSuccess: () => {
          setMedicalOpen(false);
          setToast({ severity: 'success', message: 'Apto médico actualizado.' });
        },
        onError: (error) => setMedicalError(describeMutationError(error)),
      },
    );
  };

  const openGrant = () => {
    setGrantPackage('custom');
    setGrantCredits('1');
    setGrantDays(String(DEFAULT_GRANT_DAYS));
    setGrantType('pack');
    setGrantError(null);
    setGrantOpen(true);
  };

  const selectPackage = (value: string) => {
    setGrantPackage(value);
    if (value === 'custom') {
      return;
    }
    const creditPackage = creditPackages[Number(value)];
    if (creditPackage) {
      setGrantCredits(String(creditPackage.credits));
      setGrantDays(String(creditPackage.validityDays));
    }
  };

  const submitGrant = () => {
    if (!memberId || !grantCreditsValid || !grantDaysValid) {
      return;
    }

    grantMutation.mutate(
      {
        userId: memberId,
        credits: grantCreditsValue,
        expiresAt: grantExpiryIso(grantDaysValue),
        type: grantType,
        // A selected package is a real sale: its price and name reach the
        // ledger. A custom grant sends neither, so no cash entry is recorded.
        ...(selectedPackage
          ? { price: selectedPackage.price, packageName: selectedPackage.name }
          : {}),
      },
      {
        onSuccess: () => {
          setGrantOpen(false);
          setToast({ severity: 'success', message: 'Pases otorgados.' });
        },
        onError: (error) => setGrantError(describeMutationError(error)),
      },
    );
  };

  const membershipMeta = user ? MEMBERSHIP_STATUS_META[user.membership.status] : null;
  const medicalMeta = user ? MEDICAL_STATUS_META[user.medical.status] : null;

  return (
    <Stack spacing={2}>
      <Box>
        <Button
          startIcon={<MaterialSymbol name="arrow_back" size={20} />}
          onClick={() => navigate('/staff/passes')}
          sx={{ minHeight: 44 }}
        >
          Volver a socios
        </Button>
      </Box>

      <QueryStateBoundary
        isLoading={userQuery.isLoading}
        error={userQuery.error}
        isEmpty={!user}
        emptyMessage="No encontramos a este socio."
        onRetry={() => void userQuery.refetch()}
      >
        {user && membershipMeta && medicalMeta ? (
          <Stack spacing={2}>
            <Card
              component="header"
              sx={{
                p: { xs: 2, md: 2.5 },
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
                background: `linear-gradient(140deg, ${alpha(
                  color.primaryContainer,
                  0.16,
                )}, ${color.surfaceContainerLow} 62%)`,
                borderColor: alpha(color.primaryContainer, 0.4),
              }}
            >
              <Stack direction="row" spacing={2} sx={{ alignItems: 'center', minWidth: 0 }}>
                <MemberAvatar
                  name={user.name}
                  src={user.avatarUrl}
                  size={84}
                  sx={{ border: `1px solid ${alpha(color.primaryContainer, 0.45)}` }}
                />
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="h4" component="h1" sx={{ lineHeight: 1.15 }}>
                    {user.name}
                  </Typography>
                  <Typography variant="body2" color="text.secondary" noWrap component="p">
                    {user.email}
                  </Typography>
                  <Stack
                    direction="row"
                    spacing={0.75}
                    sx={{ flexWrap: 'wrap', rowGap: 0.75, mt: 1 }}
                  >
                    {user.memberNumber != null ? (
                      <Chip
                        size="small"
                        variant="outlined"
                        label={`#${user.memberNumber}`}
                        sx={{ fontWeight: 700 }}
                      />
                    ) : null}
                    <StatusChip
                      label={STATUS_LABELS[user.status]}
                      tone={STATUS_TONES[user.status]}
                    />
                    {user.roles.map((role) => (
                      <Chip key={role} size="small" variant="outlined" label={roleLabel(role)} />
                    ))}
                  </Stack>
                </Box>
              </Stack>

              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
                <Chip
                  size="small"
                  color={membershipMeta.tone === 'default' ? 'default' : membershipMeta.tone}
                  label={
                    user.membership.dueDate
                      ? `${membershipMeta.label} · vence ${formatCalendarDate(
                          user.membership.dueDate,
                        )}`
                      : membershipMeta.label
                  }
                />
                <Chip
                  size="small"
                  color={medicalMeta.tone === 'default' ? 'default' : medicalMeta.tone}
                  label={
                    user.medical.expiresAt
                      ? `${medicalMeta.label} · vence ${formatCalendarDate(user.medical.expiresAt)}`
                      : medicalMeta.label
                  }
                />
                <Chip
                  size="small"
                  variant="outlined"
                  label={`Créditos disponibles: ${passesSummary?.availableCredits ?? 0}`}
                />
                <Chip
                  size="small"
                  variant="outlined"
                  label={`Pases activos: ${passesSummary?.activePasses ?? 0}`}
                />
              </Stack>
            </Card>

            <Box
              sx={{
                display: 'grid',
                gap: 2,
                gridTemplateColumns: {
                  xs: 'minmax(0, 1fr)',
                  md: 'repeat(2, minmax(0, 1fr))',
                },
                alignItems: 'start',
              }}
            >
              <Stack spacing={2}>
                <SectionCard
                  title="Cuota"
                  icon="payments"
                  action={
                    <Button
                      variant="contained"
                      size="small"
                      onClick={openPay}
                      sx={{ minHeight: 44 }}
                    >
                      Registrar pago
                    </Button>
                  }
                >
                  <Stack
                    direction="row"
                    spacing={1}
                    sx={{ alignItems: 'center', flexWrap: 'wrap' }}
                  >
                    <StatusChip label={membershipMeta.label} tone={membershipMeta.tone} />
                    <Typography variant="body2" color="text.secondary">
                      {user.membership.dueDate
                        ? `Vence ${formatCalendarDate(user.membership.dueDate)}`
                        : 'Sin período de cuota activo.'}
                    </Typography>
                  </Stack>
                  <Typography variant="body2">
                    {cuotaPrice === null
                      ? 'La cuota todavía no tiene un precio configurado.'
                      : `Precio de la cuota: ${formatCurrency(cuotaPrice)}`}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Con la cuota al día el socio tiene sesiones ilimitadas.
                  </Typography>
                </SectionCard>

                {canBookMember ? (
                  <SectionCard
                    title="Clases"
                    icon="event_available"
                    action={
                      <Button
                        size="small"
                        variant="outlined"
                        onClick={() => setBookOpen(true)}
                        startIcon={<MaterialSymbol name="event_available" size={18} />}
                        sx={{ minHeight: 44 }}
                      >
                        Anotar en clase
                      </Button>
                    }
                  >
                    <Typography variant="body2" color="text.secondary">
                      Anotá al socio en una clase de los próximos 7 días sin abrir la agenda.
                    </Typography>
                  </SectionCard>
                ) : null}

                <SectionCard
                  title="Apto médico"
                  icon="medical_information"
                  action={
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={openMedical}
                      sx={{ minHeight: 44 }}
                    >
                      Actualizar
                    </Button>
                  }
                >
                  <Stack
                    direction="row"
                    spacing={1}
                    sx={{ alignItems: 'center', flexWrap: 'wrap' }}
                  >
                    <StatusChip label={medicalMeta.label} tone={medicalMeta.tone} />
                    <Typography variant="body2" color="text.secondary">
                      {user.medical.expiresAt
                        ? `Vence ${formatCalendarDate(user.medical.expiresAt)}`
                        : 'Sin certificado registrado.'}
                    </Typography>
                  </Stack>
                </SectionCard>

                <SectionCard
                  title="Créditos"
                  icon="confirmation_number"
                  action={
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={openGrant}
                      sx={{ minHeight: 44 }}
                    >
                      Otorgar créditos
                    </Button>
                  }
                >
                  <Typography variant="body2" color="text.secondary">
                    {passesSummary?.availableCredits ?? 0} créditos disponibles en{' '}
                    {passesSummary?.activePasses ?? 0} pases activos.
                  </Typography>
                  {passesSummary?.nextExpiresAt ? (
                    <Typography variant="caption" color="text.secondary">
                      Próximo vencimiento: {formatCalendarDate(passesSummary.nextExpiresAt)}
                    </Typography>
                  ) : null}
                </SectionCard>
              </Stack>

              <Stack spacing={2}>
                <SectionCard title="Pases" icon="wallet">
                  <QueryStateBoundary
                    isLoading={passesQuery.isLoading}
                    error={passesQuery.error}
                    isEmpty={passes.length === 0}
                    emptyMessage="Este socio todavía no tiene pases."
                    onRetry={() => void passesQuery.refetch()}
                  >
                    <PassList passes={passes} />
                  </QueryStateBoundary>
                </SectionCard>

                <SectionCard title="Pagos de cuota" icon="receipt_long">
                  <QueryStateBoundary
                    isLoading={paymentsQuery.isLoading}
                    error={paymentsQuery.error}
                    isEmpty={payments.length === 0}
                    emptyMessage="Este socio todavía no tiene pagos registrados."
                    onRetry={() => void paymentsQuery.refetch()}
                  >
                    <Stack component="ul" spacing={1} sx={{ listStyle: 'none', m: 0, p: 0 }}>
                      {payments.map((payment) => (
                        <PaymentRow key={payment.id} payment={payment} />
                      ))}
                    </Stack>
                  </QueryStateBoundary>
                </SectionCard>

                <SectionCard title="Movimientos" icon="history">
                  <QueryStateBoundary
                    isLoading={historyQuery.isLoading}
                    error={historyQuery.error}
                    isEmpty={history.length === 0}
                    emptyMessage="Este socio todavía no tiene movimientos de créditos."
                    onRetry={() => void historyQuery.refetch()}
                  >
                    <CreditHistory movements={history} />
                  </QueryStateBoundary>
                </SectionCard>
              </Stack>
            </Box>
          </Stack>
        ) : null}
      </QueryStateBoundary>

      {user ? (
        <>
          {canBookMember ? (
            <BookMemberSessionDialog
              open={bookOpen}
              memberId={user.id}
              memberName={user.name}
              onClose={() => setBookOpen(false)}
              onFeedback={setToast}
            />
          ) : null}

          <FormDialog
            open={payOpen}
            title={`Registrar pago de ${user.name}`}
            submitLabel="Registrar pago"
            isSubmitting={payMutation.isPending}
            submitDisabled={!payAmountValid}
            error={payError}
            onClose={() => setPayOpen(false)}
            onSubmit={submitPay}
          >
            <Stack spacing={2} sx={{ pt: 1 }}>
              <TextField
                label="Monto"
                type="number"
                value={payAmount}
                onChange={(event) => setPayAmount(event.target.value)}
                error={payAmount.length > 0 && !payAmountValid}
                helperText="Importe cobrado por la cuota."
                slotProps={{ htmlInput: { min: 0, step: 0.01 } }}
                fullWidth
                required
              />
              <TextField
                label="Nota"
                value={payNote}
                onChange={(event) => setPayNote(event.target.value)}
                helperText="Opcional. Se guarda junto al pago."
                multiline
                minRows={2}
                fullWidth
              />
            </Stack>
          </FormDialog>

          <FormDialog
            open={medicalOpen}
            title="Actualizar apto médico"
            submitLabel="Guardar"
            isSubmitting={medicalMutation.isPending}
            submitDisabled={!medicalNone && medicalDate.trim().length === 0}
            error={medicalError}
            onClose={() => setMedicalOpen(false)}
            onSubmit={submitMedical}
          >
            <Stack spacing={1.5} sx={{ pt: 1 }}>
              <TextField
                label="Vence"
                type="date"
                value={medicalDate}
                onChange={(event) => setMedicalDate(event.target.value)}
                disabled={medicalNone}
                required={!medicalNone}
                slotProps={{ inputLabel: { shrink: true } }}
                fullWidth
              />
              <FormControlLabel
                control={
                  <Checkbox
                    checked={medicalNone}
                    onChange={(event) => setMedicalNone(event.target.checked)}
                  />
                }
                label="Sin apto médico"
              />
            </Stack>
          </FormDialog>

          <FormDialog
            open={grantOpen}
            title={`Otorgar créditos a ${user.name}`}
            submitLabel="Otorgar"
            isSubmitting={grantMutation.isPending}
            submitDisabled={!grantCreditsValid || !grantDaysValid}
            error={grantError}
            onClose={() => setGrantOpen(false)}
            onSubmit={submitGrant}
          >
            <Stack spacing={2} sx={{ pt: 1 }}>
              <TextField
                select
                label="Paquete"
                value={grantPackage}
                onChange={(event) => selectPackage(event.target.value)}
                helperText="Elegí un paquete para cobrarlo o cargá créditos a mano."
                fullWidth
              >
                <MenuItem value="custom">Personalizado</MenuItem>
                {creditPackages.map((creditPackage, index) => (
                  <MenuItem key={`${creditPackage.name}-${index}`} value={String(index)}>
                    {`${creditPackage.name} — ${creditPackage.credits} ${
                      creditPackage.credits === 1 ? 'clase' : 'clases'
                    } · ${formatCurrency(creditPackage.price)} · ${
                      creditPackage.validityDays
                    } días`}
                  </MenuItem>
                ))}
              </TextField>

              {selectedPackage ? (
                <Alert severity="info" icon={<MaterialSymbol name="info" size={20} />}>
                  {selectedPackage.price > 0
                    ? `Se cobrarán ${formatCurrency(
                        selectedPackage.price,
                      )} y quedarán registrados en la caja.`
                    : 'Este paquete no tiene precio: no se registra una venta.'}
                </Alert>
              ) : null}

              <TextField
                label="Créditos"
                type="number"
                value={grantCredits}
                onChange={(event) => setGrantCredits(event.target.value)}
                error={grantCredits.length > 0 && !grantCreditsValid}
                helperText={
                  grantCredits.length > 0 && !grantCreditsValid
                    ? `Ingresa un entero entre 1 y ${MAX_CREDITS}.`
                    : 'Cantidad de clases que incluye el pase.'
                }
                slotProps={{ htmlInput: { min: 1, max: MAX_CREDITS, step: 1 } }}
                fullWidth
                required
              />

              <TextField
                label="Vigencia (días)"
                type="number"
                value={grantDays}
                onChange={(event) => setGrantDays(event.target.value)}
                error={grantDays.length > 0 && !grantDaysValid}
                helperText={
                  grantDays.length > 0 && !grantDaysValid
                    ? 'Ingresa una cantidad entera de días.'
                    : 'Días que el socio tiene para usar los créditos.'
                }
                slotProps={{ htmlInput: { min: 1, max: 3650, step: 1 } }}
                fullWidth
                required
              />

              <TextField
                select
                label="Tipo de pase"
                value={grantType}
                onChange={(event) => setGrantType(event.target.value as PassType)}
                fullWidth
              >
                {GRANTABLE_PASS_TYPES.map((passType) => (
                  <MenuItem key={passType} value={passType}>
                    {PASS_TYPE_LABELS[passType]}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
          </FormDialog>
        </>
      ) : null}

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Stack>
  );
}
