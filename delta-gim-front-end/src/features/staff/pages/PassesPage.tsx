import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { Toast, describeMutationError, type ToastMessage } from '../../../components/ui/Toast';
import { useUsers } from '../../users/hooks';
import type { UserSummary } from '../../users/types';
import { CreditHistory } from '../../passes/components/CreditHistory';
import { PassList } from '../../passes/components/PassList';
import { useGrantPass, useUserPasses, useUserPassHistory } from '../../passes/hooks';
import {
  PASS_TYPES,
  PASS_TYPE_LABELS,
  defaultExpiryValue,
  formatPassInstant,
  toIsoInstant,
} from '../../passes/lib/format';
import type { PassType } from '../../passes/types';
import { DataTable, type DataTableColumn } from '../components/DataTable';
import { FormDialog } from '../components/FormDialog';
import { QueryStateBoundary } from '../components/QueryStateBoundary';

const MIN_SEARCH_LENGTH = 2;
const MAX_CREDITS = 1000;

/** Staff credits console: find a member, inspect their passes and grant one. */
export function PassesPage() {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<UserSummary | null>(null);
  const [grantOpen, setGrantOpen] = useState(false);
  const [credits, setCredits] = useState('1');
  const [expiry, setExpiry] = useState(defaultExpiryValue);
  const [type, setType] = useState<PassType>('pack');
  const [grantError, setGrantError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const lookupQuery = useUsers(
    { search, roles: ['member'], limit: 20 },
    search.trim().length >= MIN_SEARCH_LENGTH,
  );
  const passesQuery = useUserPasses(selected?.id ?? null);
  const historyQuery = useUserPassHistory(selected?.id ?? null);
  const grantMutation = useGrantPass();

  // Inactive accounts are not useful for a grant; the server already scopes tenants.
  const matches = (lookupQuery.data ?? []).filter((user) => user.status === 'active');
  const passes = passesQuery.data?.passes ?? [];
  const summary = passesQuery.data?.summary;

  const creditsValue = Number(credits);
  const creditsValid =
    Number.isInteger(creditsValue) && creditsValue >= 1 && creditsValue <= MAX_CREDITS;
  const expiresAt = toIsoInstant(expiry);
  const expiryValid = expiresAt !== null && Date.parse(expiresAt) > Date.now();

  const columns: readonly DataTableColumn<UserSummary>[] = [
    {
      id: 'name',
      header: 'Nombre',
      render: (user) => (
        <Stack>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {user.name}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {user.email}
          </Typography>
        </Stack>
      ),
    },
    {
      id: 'actions',
      header: '',
      align: 'right',
      render: (user) => (
        <Button
          size="small"
          variant={selected?.id === user.id ? 'contained' : 'outlined'}
          onClick={() => setSelected(user)}
        >
          {selected?.id === user.id ? 'Seleccionado' : 'Seleccionar'}
        </Button>
      ),
    },
  ];

  const openGrant = () => {
    setCredits('1');
    setExpiry(defaultExpiryValue());
    setType('pack');
    setGrantError(null);
    setGrantOpen(true);
  };

  const submitGrant = () => {
    if (!selected || !creditsValid || !expiryValid || !expiresAt) {
      return;
    }

    grantMutation.mutate(
      { userId: selected.id, credits: creditsValue, expiresAt, type },
      {
        onSuccess: () => {
          setGrantOpen(false);
          setToast({ severity: 'success', message: 'Pase otorgado.' });
        },
        onError: (error) => setGrantError(describeMutationError(error)),
      },
    );
  };

  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="h4" component="h1">
          Pases
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Otorga créditos a un socio y consulta sus pases.
        </Typography>
      </Box>

      <Box
        sx={{
          display: 'grid',
          gap: 2,
          gridTemplateColumns: {
            xs: 'minmax(0, 1fr)',
            // Desktop keeps the member picker beside the pass ledger instead
            // of stacking the two long tables.
            lg: 'minmax(0, 0.9fr) minmax(0, 1.1fr)',
          },
          alignItems: 'start',
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="subtitle1" sx={{ mb: 1 }}>
            Buscar un socio
          </Typography>
          <TextField
            label="Buscar un socio"
            placeholder="Nombre o correo"
            size="small"
            fullWidth
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Box sx={{ mt: 1.5 }}>
            {search.trim().length < MIN_SEARCH_LENGTH ? (
              <Alert severity="info">Escribe al menos dos caracteres para buscar.</Alert>
            ) : (
              <QueryStateBoundary
                isLoading={lookupQuery.isLoading}
                error={lookupQuery.error}
                isEmpty={matches.length === 0}
                emptyMessage="Ningún socio coincide con la búsqueda."
                onRetry={() => void lookupQuery.refetch()}
              >
                <DataTable
                  label="Búsqueda de socios"
                  columns={columns}
                  rows={matches}
                  getRowKey={(user) => user.id}
                  emptyMessage="Ningún socio coincide con la búsqueda."
                />
              </QueryStateBoundary>
            )}
          </Box>
        </Box>

        <Box sx={{ minWidth: 0 }}>
          {selected ? (
            <Paper
              component="section"
              aria-label={`Pases de ${selected.name}`}
              variant="outlined"
              sx={{ p: 2 }}
            >
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={1}
                sx={{
                  alignItems: { xs: 'flex-start', sm: 'center' },
                  justifyContent: 'space-between',
                }}
              >
                <Box>
                  <Typography variant="h6" component="h2">
                    Pases de {selected.name}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {selected.email}
                  </Typography>
                </Box>
                <Button variant="contained" onClick={openGrant}>
                  Otorgar pase
                </Button>
              </Stack>

              <Stack direction="row" spacing={1} sx={{ my: 2, flexWrap: 'wrap', rowGap: 1 }}>
                <Chip
                  size="small"
                  color="primary"
                  label={`Créditos disponibles: ${summary?.availableCredits ?? 0}`}
                />
                <Chip
                  size="small"
                  variant="outlined"
                  label={`Pases activos: ${summary?.activePasses ?? 0}`}
                />
                {summary?.nextExpiresAt ? (
                  <Chip
                    size="small"
                    variant="outlined"
                    label={`Próximo vencimiento: ${formatPassInstant(summary.nextExpiresAt)}`}
                  />
                ) : null}
              </Stack>

              <QueryStateBoundary
                isLoading={passesQuery.isLoading}
                error={passesQuery.error}
                isEmpty={passes.length === 0}
                emptyMessage="Este socio todavía no tiene pases."
                onRetry={() => void passesQuery.refetch()}
              >
                <PassList passes={passes} />
              </QueryStateBoundary>

              <Box sx={{ mt: 3 }}>
                <Typography variant="h6" component="h3" sx={{ mb: 1 }}>
                  Movimientos de {selected.name}
                </Typography>
                <QueryStateBoundary
                  isLoading={historyQuery.isLoading}
                  error={historyQuery.error}
                  isEmpty={(historyQuery.data ?? []).length === 0}
                  emptyMessage="Este socio todavía no tiene movimientos de créditos."
                  onRetry={() => void historyQuery.refetch()}
                >
                  <CreditHistory movements={historyQuery.data ?? []} />
                </QueryStateBoundary>
              </Box>
            </Paper>
          ) : (
            <Alert severity="info">Selecciona un socio para ver sus pases.</Alert>
          )}
        </Box>
      </Box>

      <FormDialog
        open={grantOpen}
        title={selected ? `Otorgar pase a ${selected.name}` : 'Otorgar pase'}
        submitLabel="Otorgar"
        isSubmitting={grantMutation.isPending}
        error={grantError}
        onClose={() => setGrantOpen(false)}
        onSubmit={submitGrant}
      >
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField
            label="Créditos"
            type="number"
            value={credits}
            onChange={(event) => setCredits(event.target.value)}
            error={credits.length > 0 && !creditsValid}
            helperText={
              credits.length > 0 && !creditsValid
                ? `Ingresa un entero entre 1 y ${MAX_CREDITS}.`
                : 'Cantidad de clases que incluye el pase.'
            }
            slotProps={{ htmlInput: { min: 1, max: MAX_CREDITS, step: 1 } }}
            fullWidth
            required
          />
          <TextField
            label="Expira"
            type="datetime-local"
            value={expiry}
            onChange={(event) => setExpiry(event.target.value)}
            error={expiry.length > 0 && !expiryValid}
            helperText={
              expiry.length > 0 && !expiryValid ? 'Debe ser una fecha futura.' : undefined
            }
            slotProps={{ inputLabel: { shrink: true } }}
            fullWidth
            required
          />
          <TextField
            select
            label="Tipo de pase"
            value={type}
            onChange={(event) => setType(event.target.value as PassType)}
            fullWidth
          >
            {PASS_TYPES.map((passType) => (
              <MenuItem key={passType} value={passType}>
                {PASS_TYPE_LABELS[passType]}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
      </FormDialog>

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Stack>
  );
}
