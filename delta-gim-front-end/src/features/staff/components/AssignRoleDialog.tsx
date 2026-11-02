import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import InputAdornment from '@mui/material/InputAdornment';
import ListItemButton from '@mui/material/ListItemButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { isSuperAdmin, roleLabel } from '../../auth/roles';
import { useUsers } from '../../users/hooks';
import type { UserSummary } from '../../users/types';
import { QueryStateBoundary } from './QueryStateBoundary';

const MIN_SEARCH_LENGTH = 2;

function initialOf(name: string): string {
  return name.trim().charAt(0).toUpperCase() || '?';
}

export interface AssignRoleDialogProps {
  readonly open: boolean;
  readonly currentUserId: string | null;
  readonly onClose: () => void;
  /** Hands the chosen directory row to the existing role editor. */
  readonly onSelect: (user: UserSummary) => void;
}

/**
 * Search-first entry point for role assignment. The staff roster only lists
 * accounts that already hold a staff role, so this picker queries the whole
 * tenant directory (members included) and forwards the chosen row to the shared
 * edit dialog. The current actor and superadmins are never offered.
 */
export function AssignRoleDialog({
  open,
  currentUserId,
  onClose,
  onSelect,
}: AssignRoleDialogProps) {
  const theme = useTheme();
  const { color } = theme.tokens;
  const [search, setSearch] = useState('');

  const trimmed = search.trim();
  const resultsQuery = useUsers(
    { search: trimmed, limit: 20 },
    open && trimmed.length >= MIN_SEARCH_LENGTH,
  );

  useEffect(() => {
    if (open) {
      setSearch('');
    }
  }, [open]);

  const needle = trimmed.toLowerCase();
  const results = (resultsQuery.data ?? []).filter(
    (user) =>
      user.id !== currentUserId &&
      !isSuperAdmin(user.roles) &&
      (user.name.toLowerCase().includes(needle) || user.email.toLowerCase().includes(needle)),
  );

  return (
    <BottomSheet
      open={open}
      title="Asignar rol"
      onClose={onClose}
      footer={
        <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button onClick={onClose}>Cancelar</Button>
        </Box>
      }
    >
      <Stack spacing={1.5} sx={{ pt: 1 }}>
        <Typography variant="body2" color="text.secondary">
          Busca a cualquier persona del gimnasio por nombre o correo y ajusta sus roles.
        </Typography>

        <TextField
          label="Buscar usuario"
          placeholder="Nombre o correo"
          fullWidth
          autoFocus
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <MaterialSymbol name="search" size={20} />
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
            emptyMessage="Ningún usuario coincide con la búsqueda."
            onRetry={() => void resultsQuery.refetch()}
          >
            <Stack role="list" aria-label="Usuarios encontrados" spacing={1}>
              {results.map((user) => (
                <Box key={user.id} role="listitem">
                  <ListItemButton
                    onClick={() => onSelect(user)}
                    sx={{
                      minHeight: 56,
                      gap: 1.5,
                      border: `1px solid ${color.outlineVariant}`,
                      borderRadius: 3,
                      bgcolor: color.surfaceContainerLow,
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
                    <Stack direction="row" spacing={0.5} sx={{ flexWrap: 'wrap', gap: 0.5 }}>
                      {user.roles.map((candidate) => (
                        <Chip
                          key={candidate}
                          size="small"
                          label={roleLabel(candidate)}
                          sx={{ fontWeight: 600 }}
                        />
                      ))}
                    </Stack>
                    <MaterialSymbol name="chevron_right" size={20} />
                  </ListItemButton>
                </Box>
              ))}
            </Stack>
          </QueryStateBoundary>
        )}
      </Stack>
    </BottomSheet>
  );
}
