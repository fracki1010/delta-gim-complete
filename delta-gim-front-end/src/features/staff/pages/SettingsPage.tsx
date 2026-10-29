import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { Toast, type ToastMessage } from '../../../components/ui/Toast';
import { useSettings, useUpdateSettings } from '../../settings/hooks';
import { QueryStateBoundary } from '../components/QueryStateBoundary';

const WHATSAPP_FORMAT_MESSAGE = 'Usá solo números, espacios, guiones y un "+" al inicio.';
const WHATSAPP_DIGITS_MESSAGE = 'El WhatsApp debe tener entre 8 y 15 dígitos.';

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

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** Admin settings: the tenant's support WhatsApp number and opening hours. */
export function SettingsPage() {
  const settingsQuery = useSettings();
  const updateMutation = useUpdateSettings();
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [supportHours, setSupportHours] = useState('');
  const [whatsappError, setWhatsappError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // The canonical settings seed the form; after a save the API-normalized
  // value replaces the raw input.
  useEffect(() => {
    if (!settingsQuery.data) {
      return;
    }
    setWhatsappNumber(settingsQuery.data.whatsappNumber ?? '');
    setSupportHours(settingsQuery.data.supportHours ?? '');
  }, [settingsQuery.data]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const error = validateWhatsapp(whatsappNumber);
    setWhatsappError(error);
    if (error) {
      return;
    }

    const number = whatsappNumber.trim();
    const hours = supportHours.trim();

    try {
      await updateMutation.mutateAsync({
        whatsappNumber: number === '' ? null : number,
        supportHours: hours === '' ? null : hours,
      });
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
        <Typography variant="h4" component="h1">
          Ajustes
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Definí cómo los socios se comunican con el gimnasio.
        </Typography>
      </Box>

      <QueryStateBoundary
        isLoading={settingsQuery.isLoading}
        error={settingsQuery.error}
        onRetry={() => void settingsQuery.refetch()}
      >
        <Card>
          <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
            <Box component="form" noValidate onSubmit={(event) => void submit(event)}>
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
                  Si dejás un campo vacío, la app mostrará que el dato todavía no está configurado.
                </Alert>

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
          </CardContent>
        </Card>
      </QueryStateBoundary>

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Stack>
  );
}
