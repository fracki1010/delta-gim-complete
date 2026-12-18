import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import { Link as RouterLink, Navigate, useParams } from 'react-router';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { Toast, type ToastMessage } from '../../../components/ui/Toast';
import { formatCurrency } from '../../../lib/format';
import { CREDIT_KIND_LABELS } from '../../passes/lib/format';
import { CREDIT_KINDS, type CreditKind } from '../../passes/types';
import { useSettings, useUpdateSettings } from '../../settings/hooks';
import type { CreditPackage, SettingsInput } from '../../settings/types';
import { QueryStateBoundary } from '../components/QueryStateBoundary';

const WHATSAPP_FORMAT_MESSAGE = 'Usá solo números, espacios, guiones y un "+" al inicio.';
const WHATSAPP_DIGITS_MESSAGE = 'El WhatsApp debe tener entre 8 y 15 dígitos.';
const CREDITS_PER_CLASS_MESSAGE = 'Los créditos por clase deben ser un entero de al menos 1.';
const GENERAL_CREDITS_MESSAGE =
  'Los créditos generales por personalizada deben ser un entero de al menos 1.';
const CHECK_IN_GRACE_MESSAGE = 'Los minutos de gracia deben ser un entero entre 0 y 1440.';
const MAX_CHECK_IN_GRACE_MINUTES = 1440;
const DEFAULT_TIMEZONE = 'America/Argentina/Buenos_Aires';
const TIMEZONE_MESSAGE =
  'Ingresá una zona horaria IANA válida, por ejemplo America/Argentina/Buenos_Aires.';
const PACKAGE_NAME_MESSAGE = 'El nombre del paquete es obligatorio.';
const PACKAGE_CREDITS_MESSAGE = 'Los créditos deben ser un entero de al menos 1.';
const PACKAGE_PRICE_MESSAGE = 'El precio debe ser un número mayor o igual a 0.';
const PACKAGE_VALIDITY_MESSAGE = 'La validez debe ser un entero de al menos 1 día.';
const MAX_PACKAGES = 20;

/** Client-side mirror of the API rule so the form can fail fast. */
function validateWhatsapp(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed === '') {
    return null;
  }
  if (!/^\+?[0-9][0-9 -]*$/.test(trimmed)) {
    return WHATSAPP_FORMAT_MESSAGE;
  }
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 8 && digits.length <= 15 ? null : WHATSAPP_DIGITS_MESSAGE;
}

function isNonNegativeNumber(value: string): boolean {
  if (value.trim() === '') {
    return false;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0;
}

function isPositiveInteger(value: string): boolean {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1;
}

const MAX_BOOKING_CUTOFF_MINUTES = 10080;
const BOOKING_CUTOFF_MESSAGE = 'Ingresá un número entero entre 0 y 10080 (7 días)';

/** Mirrors the API range for the booking cutoff. */
function validateBookingCutoff(value: string): string | null {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > MAX_BOOKING_CUTOFF_MINUTES) {
    return BOOKING_CUTOFF_MESSAGE;
  }
  return null;
}

function validateBookingWindow(value: string): string | null {
  // Blank means no horizon: members can book any class however far ahead.
  if (value.trim() === '') return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 365) {
    return 'Ingresá un número entero entre 1 y 365 días, o dejalo vacío';
  }
  return null;
}

function validateMemberCancel(value: string): string | null {
  // Blank means no limit: members can cancel until the class starts.
  if (value.trim() === '') return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 10080) {
    return 'Ingresá un número entero entre 0 y 10080, o dejalo vacío';
  }
  return null;
}

// Blank means no limit: a member may hold any number of classes per day.
function validateDailyLimit(value: string): string | null {
  if (value.trim() === '') return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 50) {
    return 'Ingresá un número entero entre 1 y 50, o dejalo vacío';
  }
  return null;
}

const REMINDER_LEAD_MESSAGE = 'Ingresá un número entero entre 5 y 1440 (24 horas)';
const INVITATION_EXPIRY_MESSAGE = 'Ingresá un número entero entre 1 y 365 días';

function validateReminderLead(value: string): string | null {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 5 || parsed > 1440) {
    return REMINDER_LEAD_MESSAGE;
  }
  return null;
}

function validateInvitationExpiry(value: string): string | null {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 365) {
    return INVITATION_EXPIRY_MESSAGE;
  }
  return null;
}

/** Mirrors the API range so the form can reject an out-of-bounds grace early. */
function validateCheckInGrace(value: string): string | null {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > MAX_CHECK_IN_GRACE_MINUTES) {
    return CHECK_IN_GRACE_MESSAGE;
  }
  return null;
}

/** Reject anything the browser cannot resolve as an IANA zone. */
function validateTimezone(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed === '') {
    return TIMEZONE_MESSAGE;
  }

  try {
    new Intl.DateTimeFormat('es-AR', { timeZone: trimmed });
    return null;
  } catch {
    return TIMEZONE_MESSAGE;
  }
}

/** Raw string fields for one editable credit package. */
interface PackageRowForm {
  readonly id: string;
  readonly name: string;
  readonly credits: string;
  readonly price: string;
  readonly validityDays: string;
  readonly kind: CreditKind;
}

interface PackageRowErrors {
  name?: string;
  credits?: string;
  price?: string;
  validityDays?: string;
}

interface PricingErrors {
  creditsPerClass?: string;
  generalCreditsForPersonal?: string;
  packages: Record<string, PackageRowErrors>;
}

let packageRowSequence = 0;

function nextPackageRowId(): string {
  packageRowSequence += 1;
  return `package-${packageRowSequence}`;
}

function emptyPackageRow(): PackageRowForm {
  return {
    id: nextPackageRowId(),
    name: '',
    credits: '1',
    price: '0',
    validityDays: '30',
    kind: 'general',
  };
}

function toPackageRows(packages: readonly CreditPackage[]): PackageRowForm[] {
  return packages.map((creditPackage) => ({
    id: nextPackageRowId(),
    name: creditPackage.name,
    credits: String(creditPackage.credits),
    price: String(creditPackage.price),
    validityDays: String(creditPackage.validityDays),
    kind: creditPackage.kind,
  }));
}

function validatePricing(
  creditsPerClass: string,
  generalCreditsForPersonal: string,
  rows: readonly PackageRowForm[],
): PricingErrors {
  const errors: PricingErrors = { packages: {} };

  if (!isPositiveInteger(creditsPerClass)) {
    errors.creditsPerClass = CREDITS_PER_CLASS_MESSAGE;
  }

  if (!isPositiveInteger(generalCreditsForPersonal)) {
    errors.generalCreditsForPersonal = GENERAL_CREDITS_MESSAGE;
  }

  for (const row of rows) {
    const rowErrors: PackageRowErrors = {};
    if (row.name.trim() === '') {
      rowErrors.name = PACKAGE_NAME_MESSAGE;
    }
    if (!isPositiveInteger(row.credits)) {
      rowErrors.credits = PACKAGE_CREDITS_MESSAGE;
    }
    if (!isNonNegativeNumber(row.price)) {
      rowErrors.price = PACKAGE_PRICE_MESSAGE;
    }
    if (!isPositiveInteger(row.validityDays)) {
      rowErrors.validityDays = PACKAGE_VALIDITY_MESSAGE;
    }
    if (Object.keys(rowErrors).length > 0) {
      errors.packages[row.id] = rowErrors;
    }
  }

  return errors;
}

function hasPricingErrors(errors: PricingErrors): boolean {
  return (
    Boolean(errors.creditsPerClass) ||
    Boolean(errors.generalCreditsForPersonal) ||
    Object.keys(errors.packages).length > 0
  );
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * Admin settings: the tenant's support contact plus the credit catalog used by
 * the desk to sell packages.
 */
export const SETTINGS_SECTIONS = [
  'gym',
  'pricing',
  'attendance',
  'bookings',
  'invitations',
] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

const SECTION_HEADERS: Record<SettingsSection, { title: string; description: string }> = {
  gym: {
    title: 'Gimnasio',
    description: 'Cómo te contactan los socios y en qué zona horaria opera el gimnasio.',
  },
  pricing: {
    title: 'Créditos y precios',
    description: 'Cuántos créditos cuesta cada clase y qué paquetes se venden.',
  },
  attendance: {
    title: 'Asistencia',
    description: 'Hasta cuándo se puede marcar presente después de una clase.',
  },
  bookings: {
    title: 'Inscripciones',
    description: 'Hasta cuándo pueden anotarse los socios y cuándo se les avisa antes de la clase.',
  },
  invitations: {
    title: 'Invitaciones',
    description: 'Cuánto tiempo sigue válida una invitación si no elegís otro plazo.',
  },
};

/** Route wrapper: an unknown section name goes back to the settings index. */
export function SettingsSectionRoute() {
  const { section } = useParams();
  if (!SETTINGS_SECTIONS.includes(section as SettingsSection)) {
    return <Navigate to="/staff/settings" replace />;
  }
  return <SettingsSectionPage section={section as SettingsSection} />;
}

export function SettingsSectionPage({ section }: { section: SettingsSection }) {
  const theme = useTheme();
  const settingsQuery = useSettings();
  const updateMutation = useUpdateSettings();
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [supportHours, setSupportHours] = useState('');
  const [timezone, setTimezone] = useState(DEFAULT_TIMEZONE);
  const [creditsPerClass, setCreditsPerClass] = useState('1');
  const [generalCreditsForPersonal, setGeneralCreditsForPersonal] = useState('3');
  const [checkInGraceMinutes, setCheckInGraceMinutes] = useState('60');
  const [bookingCutoffMinutes, setBookingCutoffMinutes] = useState('60');
  const [bookingCutoffError, setBookingCutoffError] = useState<string | null>(null);
  const [bookingWindow, setBookingWindow] = useState('');
  const [bookingWindowError, setBookingWindowError] = useState<string | null>(null);
  const [memberCancelCutoff, setMemberCancelCutoff] = useState('');
  const [memberCancelError, setMemberCancelError] = useState<string | null>(null);
  const [dailyLimit, setDailyLimit] = useState('');
  const [dailyLimitError, setDailyLimitError] = useState<string | null>(null);
  const [reminderLeadMinutes, setReminderLeadMinutes] = useState('60');
  const [reminderLeadError, setReminderLeadError] = useState<string | null>(null);
  const [invitationExpiryDays, setInvitationExpiryDays] = useState('7');
  const [invitationExpiryError, setInvitationExpiryError] = useState<string | null>(null);
  const [packages, setPackages] = useState<PackageRowForm[]>([]);
  const [whatsappError, setWhatsappError] = useState<string | null>(null);
  const [timezoneError, setTimezoneError] = useState<string | null>(null);
  const [checkInGraceError, setCheckInGraceError] = useState<string | null>(null);
  const [pricingErrors, setPricingErrors] = useState<PricingErrors>({ packages: {} });
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // The canonical settings seed the form; after a save the API-normalized
  // value replaces the raw input.
  useEffect(() => {
    if (!settingsQuery.data) {
      return;
    }
    setWhatsappNumber(settingsQuery.data.whatsappNumber ?? '');
    setSupportHours(settingsQuery.data.supportHours ?? '');
    setTimezone(settingsQuery.data.timezone ?? DEFAULT_TIMEZONE);
    setCreditsPerClass(String(settingsQuery.data.creditsPerClass));
    setGeneralCreditsForPersonal(String(settingsQuery.data.generalCreditsForPersonal));
    setCheckInGraceMinutes(String(settingsQuery.data.checkInGraceMinutes ?? 60));
    setBookingCutoffMinutes(String(settingsQuery.data.bookingCutoffMinutes ?? 60));
    setBookingWindow(String(settingsQuery.data.bookingWindowDays ?? ''));
    setMemberCancelCutoff(String(settingsQuery.data.memberCancelCutoffMinutes ?? ''));
    setDailyLimit(String(settingsQuery.data.memberDailyBookingLimit ?? ''));
    setReminderLeadMinutes(String(settingsQuery.data.reminderLeadMinutes ?? 60));
    setInvitationExpiryDays(String(settingsQuery.data.invitationExpiryDays ?? 7));
    setPackages(toPackageRows(settingsQuery.data.creditPackages ?? []));
  }, [settingsQuery.data]);

  const updatePackage = (
    id: string,
    field: keyof Omit<PackageRowForm, 'id' | 'kind'>,
    value: string,
  ) => {
    setPackages((current) =>
      current.map((row) => (row.id === id ? { ...row, [field]: value } : row)),
    );
    setPricingErrors((current) => {
      const rows = { ...current.packages };
      if (rows[id]) {
        const row = { ...rows[id] };
        delete row[field];
        if (Object.keys(row).length === 0) {
          delete rows[id];
        } else {
          rows[id] = row;
        }
      }
      return { ...current, packages: rows };
    });
  };

  const updatePackageKind = (id: string, kind: CreditKind) => {
    setPackages((current) => current.map((row) => (row.id === id ? { ...row, kind } : row)));
  };

  const addPackage = () => {
    setPackages((current) => {
      if (current.length >= MAX_PACKAGES) {
        return current;
      }
      return [...current, emptyPackageRow()];
    });
  };

  const removePackage = (id: string) => {
    setPackages((current) => current.filter((row) => row.id !== id));
    setPricingErrors((current) => {
      const rows = { ...current.packages };
      delete rows[id];
      return { ...current, packages: rows };
    });
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    // Each section validates and sends only its own fields, so saving one
    // screen can never overwrite a value that belongs to another.
    const payload: SettingsInput = {};

    if (section === 'gym') {
      const error = validateWhatsapp(whatsappNumber);
      setWhatsappError(error);
      const zoneError = validateTimezone(timezone);
      setTimezoneError(zoneError);
      if (error || zoneError) return;

      const number = whatsappNumber.trim();
      const hours = supportHours.trim();
      Object.assign(payload, {
        whatsappNumber: number === '' ? null : number,
        supportHours: hours === '' ? null : hours,
        timezone: timezone.trim(),
      });
    }

    if (section === 'pricing') {
      const nextPricingErrors = validatePricing(
        creditsPerClass,
        generalCreditsForPersonal,
        packages,
      );
      setPricingErrors(nextPricingErrors);
      if (hasPricingErrors(nextPricingErrors)) return;

      Object.assign(payload, {
        creditsPerClass: Number(creditsPerClass),
        generalCreditsForPersonal: Number(generalCreditsForPersonal),
        creditPackages: packages.map((row) => ({
          name: row.name.trim(),
          credits: Number(row.credits),
          price: Number(row.price),
          validityDays: Number(row.validityDays),
          kind: row.kind,
        })),
      });
    }

    if (section === 'attendance') {
      const graceError = validateCheckInGrace(checkInGraceMinutes);
      setCheckInGraceError(graceError);
      if (graceError) return;
      payload.checkInGraceMinutes = Number(checkInGraceMinutes);
    }

    if (section === 'bookings') {
      const cutoffError = validateBookingCutoff(bookingCutoffMinutes);
      setBookingCutoffError(cutoffError);
      const reminderError = validateReminderLead(reminderLeadMinutes);
      setReminderLeadError(reminderError);
      const cancelError = validateMemberCancel(memberCancelCutoff);
      setMemberCancelError(cancelError);
      const limitError = validateDailyLimit(dailyLimit);
      setDailyLimitError(limitError);
      const windowError = validateBookingWindow(bookingWindow);
      setBookingWindowError(windowError);
      if (cutoffError || reminderError || cancelError || limitError || windowError) return;
      payload.memberDailyBookingLimit = dailyLimit.trim() === '' ? null : Number(dailyLimit);
      payload.bookingWindowDays = bookingWindow.trim() === '' ? null : Number(bookingWindow);
      payload.bookingCutoffMinutes = Number(bookingCutoffMinutes);
      payload.memberCancelCutoffMinutes =
        memberCancelCutoff.trim() === '' ? null : Number(memberCancelCutoff);
      payload.reminderLeadMinutes = Number(reminderLeadMinutes);
    }

    if (section === 'invitations') {
      const expiryError = validateInvitationExpiry(invitationExpiryDays);
      setInvitationExpiryError(expiryError);
      if (expiryError) return;
      payload.invitationExpiryDays = Number(invitationExpiryDays);
    }

    try {
      await updateMutation.mutateAsync(payload);
      setToast({ message: 'Ajustes guardados.', severity: 'success' });
    } catch (failure) {
      setToast({
        message: messageOf(failure, 'No se pudieron guardar los ajustes.'),
        severity: 'error',
      });
    }
  };

  return (
    <Stack spacing={3}>
      <Box>
        <Button
          component={RouterLink}
          to="/staff/settings"
          startIcon={<MaterialSymbol name="arrow_back" size={18} />}
          sx={{ mb: 1, px: 0 }}
        >
          Ajustes
        </Button>
        <Typography variant="h4" component="h1">
          {SECTION_HEADERS[section].title}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {SECTION_HEADERS[section].description}
        </Typography>
      </Box>

      <QueryStateBoundary
        isLoading={settingsQuery.isLoading}
        error={settingsQuery.error}
        onRetry={() => void settingsQuery.refetch()}
      >
        <Box component="form" noValidate onSubmit={(event) => void submit(event)}>
          <Stack spacing={3}>
            {section === 'gym' ? (
              <Card>
                <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
                  <Stack spacing={2.5}>
                    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'flex-start' }}>
                      <Box aria-hidden sx={{ color: 'primary.main', mt: 0.25 }}>
                        <MaterialSymbol name="support_agent" size={22} />
                      </Box>
                      <Box>
                        <Typography variant="h6" component="h2">
                          Contacto de soporte
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          Este número recibe los mensajes de soporte de los socios desde la app.
                        </Typography>
                      </Box>
                    </Stack>

                    <TextField
                      label="WhatsApp de soporte"
                      type="tel"
                      value={whatsappNumber}
                      onChange={(event) => {
                        setWhatsappNumber(event.target.value);
                        if (whatsappError) {
                          setWhatsappError(null);
                        }
                      }}
                      error={Boolean(whatsappError)}
                      helperText={whatsappError ?? 'Por ejemplo: +54 9 11 1234-5678'}
                      placeholder="+54 9 11 1234-5678"
                      autoComplete="tel"
                      fullWidth
                    />

                    <TextField
                      label="Horario de atención"
                      value={supportHours}
                      onChange={(event) => setSupportHours(event.target.value)}
                      helperText="Por ejemplo: Lunes a viernes de 8 a 22 h · Sábados de 9 a 13 h"
                      slotProps={{ htmlInput: { maxLength: 120 } }}
                      fullWidth
                    />

                    <Alert severity="info" icon={<MaterialSymbol name="info" size={20} />}>
                      Si dejás un campo vacío, la app mostrará que el dato todavía no está
                      configurado.
                    </Alert>
                  </Stack>
                </CardContent>
              </Card>
            ) : null}

            {section === 'gym' ? (
              <Card>
                <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
                  <Stack spacing={2.5}>
                    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'flex-start' }}>
                      <Box aria-hidden sx={{ color: 'primary.main', mt: 0.25 }}>
                        <MaterialSymbol name="schedule" size={22} />
                      </Box>
                      <Box>
                        <Typography variant="h6" component="h2">
                          Zona horaria
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          Se usa para agrupar la agenda y calcular los días del gimnasio.
                        </Typography>
                      </Box>
                    </Stack>

                    <TextField
                      label="Zona horaria"
                      value={timezone}
                      onChange={(event) => {
                        setTimezone(event.target.value);
                        if (timezoneError) {
                          setTimezoneError(null);
                        }
                      }}
                      error={Boolean(timezoneError)}
                      helperText={
                        timezoneError ?? 'Formato IANA, por ejemplo America/Argentina/Buenos_Aires.'
                      }
                      placeholder={DEFAULT_TIMEZONE}
                      slotProps={{ htmlInput: { maxLength: 64 } }}
                      sx={{ maxWidth: { sm: 420 } }}
                      fullWidth
                    />
                  </Stack>
                </CardContent>
              </Card>
            ) : null}

            {section === 'pricing' ? (
              <Card>
                <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
                  <Stack spacing={2.5}>
                    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'flex-start' }}>
                      <Box aria-hidden sx={{ color: 'primary.main', mt: 0.25 }}>
                        <MaterialSymbol name="payments" size={22} />
                      </Box>
                      <Box>
                        <Typography variant="h6" component="h2">
                          Precios
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          Cada reserva consume créditos. Definí cuántos cuesta una clase y qué
                          paquetes puede comprar el socio.
                        </Typography>
                      </Box>
                    </Stack>

                    <Box
                      sx={{
                        display: 'grid',
                        gap: 2,
                        gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
                        maxWidth: { sm: 640 },
                      }}
                    >
                      <TextField
                        label="Créditos por clase"
                        type="number"
                        value={creditsPerClass}
                        onChange={(event) => {
                          setCreditsPerClass(event.target.value);
                          if (pricingErrors.creditsPerClass) {
                            setPricingErrors((current) => ({
                              ...current,
                              creditsPerClass: undefined,
                            }));
                          }
                        }}
                        error={Boolean(pricingErrors.creditsPerClass)}
                        helperText={
                          pricingErrors.creditsPerClass ?? 'Cuánto consume una reserva por clase.'
                        }
                        slotProps={{ htmlInput: { min: 1, step: 1 } }}
                        fullWidth
                      />
                      <TextField
                        label="Créditos generales por personalizada"
                        type="number"
                        value={generalCreditsForPersonal}
                        onChange={(event) => {
                          setGeneralCreditsForPersonal(event.target.value);
                          if (pricingErrors.generalCreditsForPersonal) {
                            setPricingErrors((current) => ({
                              ...current,
                              generalCreditsForPersonal: undefined,
                            }));
                          }
                        }}
                        error={Boolean(pricingErrors.generalCreditsForPersonal)}
                        helperText={
                          pricingErrors.generalCreditsForPersonal ??
                          'Cuántos créditos generales cuesta una clase personalizada sin pase personal.'
                        }
                        slotProps={{ htmlInput: { min: 1, step: 1 } }}
                        fullWidth
                      />
                    </Box>

                    <Box>
                      <Stack
                        direction="row"
                        sx={{
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          flexWrap: 'wrap',
                          gap: 1,
                          mb: 1.5,
                        }}
                      >
                        <Box>
                          <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700 }}>
                            Paquetes de créditos
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            El recepcionista los elige al vender créditos.
                          </Typography>
                        </Box>
                        <Button
                          type="button"
                          variant="outlined"
                          size="small"
                          onClick={addPackage}
                          disabled={packages.length >= MAX_PACKAGES}
                          startIcon={<MaterialSymbol name="add" size={18} />}
                          sx={{ minHeight: 44 }}
                        >
                          Agregar paquete
                        </Button>
                      </Stack>

                      {packages.length === 0 ? (
                        <Alert severity="info">
                          Todavía no hay paquetes cargados. Agregá el primero para vender créditos.
                        </Alert>
                      ) : (
                        <Stack spacing={1.5}>
                          {packages.map((row) => {
                            const rowErrors = pricingErrors.packages[row.id] ?? {};
                            return (
                              <Paper
                                key={row.id}
                                elevation={0}
                                sx={{
                                  p: 1.5,
                                  borderRadius: 2,
                                  border: 1,
                                  borderColor: 'divider',
                                  bgcolor: theme.tokens.color.surfaceContainerLow,
                                }}
                              >
                                <Stack spacing={1.5}>
                                  <Stack
                                    direction="row"
                                    sx={{ alignItems: 'center', justifyContent: 'space-between' }}
                                  >
                                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                                      Paquete
                                    </Typography>
                                    <IconButton
                                      aria-label={`Quitar ${row.name.trim() || 'paquete'}`}
                                      onClick={() => removePackage(row.id)}
                                      sx={{ minWidth: 44, minHeight: 44 }}
                                    >
                                      <MaterialSymbol name="delete" size={20} />
                                    </IconButton>
                                  </Stack>

                                  <TextField
                                    label="Nombre del paquete"
                                    value={row.name}
                                    onChange={(event) =>
                                      updatePackage(row.id, 'name', event.target.value)
                                    }
                                    error={Boolean(rowErrors.name)}
                                    helperText={rowErrors.name}
                                    slotProps={{ htmlInput: { maxLength: 40 } }}
                                    fullWidth
                                  />

                                  <Box
                                    sx={{
                                      display: 'grid',
                                      gap: 1.5,
                                      gridTemplateColumns: {
                                        xs: '1fr',
                                        sm: 'repeat(3, minmax(0, 1fr))',
                                      },
                                    }}
                                  >
                                    <TextField
                                      label="Créditos"
                                      type="number"
                                      value={row.credits}
                                      onChange={(event) =>
                                        updatePackage(row.id, 'credits', event.target.value)
                                      }
                                      error={Boolean(rowErrors.credits)}
                                      helperText={rowErrors.credits}
                                      slotProps={{ htmlInput: { min: 1, step: 1 } }}
                                      fullWidth
                                    />
                                    <TextField
                                      label="Precio"
                                      type="number"
                                      value={row.price}
                                      onChange={(event) =>
                                        updatePackage(row.id, 'price', event.target.value)
                                      }
                                      error={Boolean(rowErrors.price)}
                                      helperText={rowErrors.price}
                                      slotProps={{ htmlInput: { min: 0, step: 0.01 } }}
                                      fullWidth
                                    />
                                    <TextField
                                      label="Validez (días)"
                                      type="number"
                                      value={row.validityDays}
                                      onChange={(event) =>
                                        updatePackage(row.id, 'validityDays', event.target.value)
                                      }
                                      error={Boolean(rowErrors.validityDays)}
                                      helperText={rowErrors.validityDays}
                                      slotProps={{ htmlInput: { min: 1, step: 1 } }}
                                      fullWidth
                                    />
                                  </Box>

                                  <TextField
                                    select
                                    label="Tipo de crédito"
                                    value={row.kind}
                                    onChange={(event) =>
                                      updatePackageKind(row.id, event.target.value as CreditKind)
                                    }
                                    helperText="Familia de créditos que otorga este paquete."
                                    fullWidth
                                  >
                                    {CREDIT_KINDS.map((kind) => (
                                      <MenuItem key={kind} value={kind}>
                                        {CREDIT_KIND_LABELS[kind]}
                                      </MenuItem>
                                    ))}
                                  </TextField>

                                  {isNonNegativeNumber(row.price) ? (
                                    <Typography variant="caption" color="text.secondary">
                                      Se venderá por {formatCurrency(Number(row.price))}.
                                    </Typography>
                                  ) : null}
                                </Stack>
                              </Paper>
                            );
                          })}
                        </Stack>
                      )}
                    </Box>
                  </Stack>
                </CardContent>
              </Card>
            ) : null}

            {section === 'attendance' ? (
              <Card>
                <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
                  <Stack spacing={2.5}>
                    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'flex-start' }}>
                      <Box aria-hidden sx={{ color: 'primary.main', mt: 0.25 }}>
                        <MaterialSymbol name="how_to_reg" size={22} />
                      </Box>
                      <Box>
                        <Typography variant="h6" component="h2">
                          Check-in
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          Definí hasta cuándo se puede marcar la asistencia después de una clase.
                        </Typography>
                      </Box>
                    </Stack>

                    <TextField
                      label="Minutos de gracia para el check-in"
                      type="number"
                      value={checkInGraceMinutes}
                      onChange={(event) => {
                        setCheckInGraceMinutes(event.target.value);
                        if (checkInGraceError) {
                          setCheckInGraceError(null);
                        }
                      }}
                      error={Boolean(checkInGraceError)}
                      helperText={
                        checkInGraceError ?? 'Cuánto después del fin se puede marcar presente'
                      }
                      slotProps={{ htmlInput: { min: 0, max: 1440, step: 1 } }}
                      sx={{ maxWidth: { sm: 320 } }}
                      fullWidth
                    />
                  </Stack>
                </CardContent>
              </Card>
            ) : null}
            {section === 'bookings' ? (
              <Card>
                <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
                  <Stack spacing={2.5}>
                    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'flex-start' }}>
                      <Box aria-hidden sx={{ color: 'primary.main', mt: 0.25 }}>
                        <MaterialSymbol name="event_available" size={22} />
                      </Box>
                      <Box>
                        <Typography variant="h6" component="h2">
                          Cierre de inscripciones
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          Definí hasta cuándo pueden anotarse los socios antes de cada clase.
                        </Typography>
                      </Box>
                    </Stack>

                    <TextField
                      label="Cierre de inscripciones (minutos antes de la clase)"
                      type="number"
                      value={bookingCutoffMinutes}
                      onChange={(event) => {
                        setBookingCutoffMinutes(event.target.value);
                        if (bookingCutoffError) {
                          setBookingCutoffError(null);
                        }
                      }}
                      error={Boolean(bookingCutoffError)}
                      helperText={
                        bookingCutoffError ??
                        'Hasta cuántos minutos antes del inicio pueden anotarse los socios'
                      }
                      slotProps={{
                        htmlInput: { min: 0, max: MAX_BOOKING_CUTOFF_MINUTES, step: 1 },
                      }}
                      sx={{ maxWidth: { sm: 320 } }}
                      fullWidth
                    />

                    <TextField
                      label="Recordatorio antes de la clase (minutos)"
                      type="number"
                      value={reminderLeadMinutes}
                      onChange={(event) => {
                        setReminderLeadMinutes(event.target.value);
                        if (reminderLeadError) {
                          setReminderLeadError(null);
                        }
                      }}
                      error={Boolean(reminderLeadError)}
                      helperText={
                        reminderLeadError ??
                        'Cuánto antes de la clase llega el aviso a los socios anotados'
                      }
                      slotProps={{ htmlInput: { min: 5, max: 1440, step: 1 } }}
                      sx={{ maxWidth: { sm: 320 } }}
                      fullWidth
                    />

                    <TextField
                      label="Cancelación del socio (minutos antes de la clase)"
                      type="number"
                      value={memberCancelCutoff}
                      onChange={(event) => {
                        setMemberCancelCutoff(event.target.value);
                        if (memberCancelError) {
                          setMemberCancelError(null);
                        }
                      }}
                      error={Boolean(memberCancelError)}
                      helperText={
                        memberCancelError ??
                        'Después de este plazo, el socio cancela, libera el lugar y pierde el crédito. Vacío: siempre se devuelve'
                      }
                      slotProps={{ htmlInput: { min: 0, max: 10080, step: 1 } }}
                      sx={{ maxWidth: { sm: 320 } }}
                      fullWidth
                    />

                    <TextField
                      label="Límite de reservas por día del socio"
                      type="number"
                      value={dailyLimit}
                      onChange={(event) => {
                        setDailyLimit(event.target.value);
                        if (dailyLimitError) {
                          setDailyLimitError(null);
                        }
                      }}
                      error={Boolean(dailyLimitError)}
                      helperText={
                        dailyLimitError ??
                        'Máximo de clases que el socio puede reservar en un mismo día. Vacío: sin límite'
                      }
                      slotProps={{ htmlInput: { min: 1, max: 50, step: 1 } }}
                      sx={{ maxWidth: { sm: 320 } }}
                      fullWidth
                    />

                    <TextField
                      label="Ventana de reserva (días antes de la clase)"
                      type="number"
                      value={bookingWindow}
                      onChange={(event) => {
                        setBookingWindow(event.target.value);
                        if (bookingWindowError) {
                          setBookingWindowError(null);
                        }
                      }}
                      error={Boolean(bookingWindowError)}
                      helperText={
                        bookingWindowError ??
                        'Vacío: los socios pueden anotarse en cualquier clase futura'
                      }
                      slotProps={{ htmlInput: { min: 1, max: 365, step: 1 } }}
                      sx={{ maxWidth: { sm: 320 } }}
                      fullWidth
                    />
                  </Stack>
                </CardContent>
              </Card>
            ) : null}

            {section === 'invitations' ? (
              <Card>
                <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
                  <Stack spacing={2.5}>
                    <TextField
                      label="Días de validez de la invitación"
                      type="number"
                      value={invitationExpiryDays}
                      onChange={(event) => {
                        setInvitationExpiryDays(event.target.value);
                        if (invitationExpiryError) {
                          setInvitationExpiryError(null);
                        }
                      }}
                      error={Boolean(invitationExpiryError)}
                      helperText={
                        invitationExpiryError ??
                        'Se usa cuando la invitación no define sus propios días'
                      }
                      slotProps={{ htmlInput: { min: 1, max: 365, step: 1 } }}
                      sx={{ maxWidth: { sm: 320 } }}
                      fullWidth
                    />
                  </Stack>
                </CardContent>
              </Card>
            ) : null}

            <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button
                type="submit"
                variant="contained"
                disabled={updateMutation.isPending}
                startIcon={<MaterialSymbol name="save" size={18} />}
              >
                {updateMutation.isPending ? 'Guardando…' : 'Guardar cambios'}
              </Button>
            </Box>
          </Stack>
        </Box>
      </QueryStateBoundary>

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Stack>
  );
}
