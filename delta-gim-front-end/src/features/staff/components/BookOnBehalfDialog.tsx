import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import InputAdornment from '@mui/material/InputAdornment';
import ListItemButton from '@mui/material/ListItemButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import type { ToastMessage } from '../../../components/ui/Toast';
import { ApiError } from '../../../lib/api-client';
import { useBookOnBehalf } from '../../bookings/hooks';
import { useUsers } from '../../users/hooks';
import type { UserSummary } from '../../users/types';
import { FormDialog } from './FormDialog';
import { QueryStateBoundary } from './QueryStateBoundary';

const MIN_SEARCH_LENGTH = 2;

/**
 * Staff-facing copy for the on-behalf booking failures. Member-facing variants
 * live in the shared Toast mapper and speak in the second person, so the desk
 * keeps its own vocabulary here.
 */
const ERROR_MESSAGES: Record<string, string> = {
  SESSION_FULL: 'La sesión está llena.',
  NO_ACTIVE_PASS: 'El socio no tiene créditos activos.',
  ALREADY_BOOKED: 'El socio ya tiene una reserva en esta sesión.',
  SESSION_STARTED: 'La sesión ya comenzó.',
  SESSION_CANCELLED: 'La sesión está cancelada.',
  USER_NOT_FOUND: 'No se encontró el socio.',
};

/** Shared by the session-first and member-first desk booking flows. */
export function describeOnBehalfError(error: unknown): string {
  if (error instanceof ApiError) {
    return ERROR_MESSAGES[error.code] ?? error.message;
  }
  return 'No se pudo anotar al socio. Inténtalo de nuevo.';
}

function initialOf(name: string): string {
  return name.trim().charAt(0).toUpperCase() || '?';
}

export interface BookOnBehalfDialogProps {
  readonly open: boolean;
  readonly sessionId: string;
  readonly onClose: () => void;
  readonly onFeedback: (toast: ToastMessage) => void;
}

/**
 * Desk flow to add a member to the selected session: search active members,
 * pick one, then submit. The dialog stays open and shows mapped server errors so
 * staff can correct the choice without losing context.
 */
export function BookOnBehalfDialog({
  open,
  sessionId,
  onClose,
  onFeedback,
}: BookOnBehalfDialogProps) {
  const theme = useTheme();
  const { color } = theme.tokens;
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<UserSummary | null>(null);
  const mutation = useBookOnBehalf();

  const trimmed = search.trim();
  const resultsQuery = useUsers(
    { search: trimmed, roles: ['member'], limit: 20 },
    open && trimmed.length >= MIN_SEARCH_LENGTH,
  );
  // Inactive accounts cannot book; the server already scopes tenants.
  const results = (resultsQuery.data ?? []).filter((user) => user.status === 'active');

  useEffect(() => {
    if (!open) return;
    setSearch('');
    setSelected(null);
    mutation.reset();
  }, [open]);

  const submit = () => {
    if (!selected) return;
    mutation.mutate(
      { sessionId, userId: selected.id },
      {
        onSuccess: () => {
          onFeedback({ message: 'Socio anotado.', severity: 'success' });
          onClose();
        },
      },
    );
  };

  return (
    <FormDialog
      open={open}
      title="Anotar socio en la sesión"
      submitLabel={mutation.isPending ? 'Anotando…' : 'Anotar en la sesión'}
      submitDisabled={selected === null}
      isSubmitting={mutation.isPending}
      error={mutation.isError ? describeOnBehalfError(mutation.error) : null}
      onClose={onClose}
      onSubmit={submit}
    >
      <Stack spacing={1.5} sx={{ pt: 1 }}>
        <TextField
          label="Buscar socio"
          placeholder="Nombre o correo"
          size="small"
          fullWidth
          autoFocus
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setSelected(null);
          }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <MaterialSymbol name="search" size={18} />
                </InputAdornment>
              ),
            },
          }}
        />

        {trimmed.length < MIN_SEARCH_LENGTH ? (
          <Alert severity="info">Escribe al menos dos caracteres para buscar.</Alert>
        ) : (
          <QueryStateBoundary
            isLoading={resultsQuery.isLoading}
            error={resultsQuery.error}
            isEmpty={results.length === 0}
            emptyMessage="Ningún socio coincide con la búsqueda."
            onRetry={() => void resultsQuery.refetch()}
          >
            <Stack role="list" aria-label="Resultados de socios" spacing={1}>
              {results.map((user) => {
                const isSelected = selected?.id === user.id;

                return (
                  <Box key={user.id} role="listitem">
                    <ListItemButton
                      selected={isSelected}
                      aria-pressed={isSelected}
                      onClick={() => setSelected(user)}
                      sx={{
                        gap: 1.5,
                        border: `1px solid ${isSelected ? alpha(color.primaryContainer, 0.7) : color.outlineVariant}`,
                        borderRadius: 3,
                        bgcolor: isSelected
                          ? alpha(color.primaryContainer, 0.14)
                          : color.surfaceContainerLow,
                        '&.Mui-selected': {
                          bgcolor: alpha(color.primaryContainer, 0.14),
                        },
                        '&.Mui-selected:hover': {
                          bgcolor: alpha(color.primaryContainer, 0.2),
                        },
                      }}
                    >
                      <Avatar
                        aria-hidden
                        sx={{
                          width: 36,
                          height: 36,
                          fontWeight: 700,
                          color: color.primaryContainer,
                          bgcolor: alpha(color.primaryContainer, 0.14),
                          border: `1px solid ${alpha(color.primaryContainer, 0.35)}`,
                        }}
                      >
                        {initialOf(user.name)}
                      </Avatar>
                      <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                        <Typography variant="subtitle2" noWrap sx={{ fontWeight: 700 }}>
                          {user.name}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" noWrap component="p">
                          {user.email}
                        </Typography>
                      </Box>
                      {isSelected ? <MaterialSymbol name="check_circle" size={20} /> : null}
                    </ListItemButton>
                  </Box>
                );
              })}
            </Stack>
          </QueryStateBoundary>
        )}

        {selected ? (
          <Typography variant="caption" color="text.secondary">
            Anotando a <strong>{selected.name}</strong> ({selected.email}).
          </Typography>
        ) : null}
      </Stack>
    </FormDialog>
  );
}
