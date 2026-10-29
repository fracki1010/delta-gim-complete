import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import MenuItem from '@mui/material/MenuItem';
import Pagination from '@mui/material/Pagination';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { alpha, useTheme } from '@mui/material/styles';
import { BottomSheet } from '../../../components/ui/BottomSheet';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { Toast, describeMutationError, type ToastMessage } from '../../../components/ui/Toast';
import { useGrantPass } from '../../passes/hooks';
import {
  PASS_TYPES,
  PASS_TYPE_LABELS,
  defaultExpiryValue,
  toIsoInstant,
} from '../../passes/lib/format';
import type { PassType } from '../../passes/types';
import { useUsersPage } from '../../users/hooks';
import type { UserSummary } from '../../users/types';
import { FormDialog } from '../components/FormDialog';
import { MemberPassesPanel } from '../components/MemberPassesPanel';
import { MEDICAL_STATUS_META, MEMBERSHIP_STATUS_META } from '../components/memberStatus';
import { QueryStateBoundary } from '../components/QueryStateBoundary';
import { StatusChip } from '../components/StatusChip';

const PAGE_SIZE = 10;
const MIN_SEARCH_LENGTH = 2;
const SEARCH_DEBOUNCE_MS = 300;
const MAX_CREDITS = 1000;

/** Wait for typing to settle so each keystroke does not hit the directory. */
function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}

function initialOf(name: string): string {
  return name.trim().charAt(0).toUpperCase() || '?';
}

/** Staff credits console: find a member, page through the directory and grant passes. */
export function PassesPage() {
  const theme = useTheme();
  const { color } = theme.tokens;
  const isDesktop = useMediaQuery(theme.breakpoints.up('lg'));

  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<UserSummary | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [grantOpen, setGrantOpen] = useState(false);
  const [credits, setCredits] = useState('1');
  const [expiry, setExpiry] = useState(defaultExpiryValue);
  const [type, setType] = useState<PassType>('pack');
  const [grantError, setGrantError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const debouncedSearch = useDebouncedValue(searchInput.trim(), SEARCH_DEBOUNCE_MS);
  const canSearch = debouncedSearch.length >= MIN_SEARCH_LENGTH;

  const membersQuery = useUsersPage(
    { search: debouncedSearch, roles: ['member'], limit: PAGE_SIZE, page },
    canSearch,
  );
  const grantMutation = useGrantPass();

  const members = membersQuery.data?.users ?? [];
  const total = membersQuery.data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const rangeStart = total === 0 ? 0 : Math.min((page - 1) * PAGE_SIZE + 1, total);
  const rangeEnd = Math.min(page * PAGE_SIZE, total);

  const creditsValue = Number(credits);
  const creditsValid =
    Number.isInteger(creditsValue) && creditsValue >= 1 && creditsValue <= MAX_CREDITS;
  const expiresAt = toIsoInstant(expiry);
  const expiryValid = expiresAt !== null && Date.parse(expiresAt) > Date.now();

  const handleSearchChange = (value: string) => {
    setSearchInput(value);
    // A new search always starts at the first page of its own result set.
    setPage(1);
  };

  const clearSearch = () => {
    setSearchInput('');
    setPage(1);
  };

  const selectMember = (member: UserSummary) => {
    setSelected(member);
    setSheetOpen(true);
  };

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

  const memberList = (
    <>
      <TextField
        label="Buscar un socio"
        placeholder="Nombre o correo"
        size="small"
        fullWidth
        value={searchInput}
        onChange={(event) => handleSearchChange(event.target.value)}
        slotProps={{
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <MaterialSymbol name="search" size={20} />
              </InputAdornment>
            ),
            endAdornment: searchInput ? (
              <InputAdornment position="end">
                <IconButton aria-label="Limpiar búsqueda" size="small" onClick={clearSearch}>
                  <MaterialSymbol name="close" size={18} />
                </IconButton>
              </InputAdornment>
            ) : undefined,
          },
        }}
      />

      <Box sx={{ mt: 1.5 }}>
        {!canSearch ? (
          <Alert severity="info">Escribe al menos dos caracteres para buscar.</Alert>
        ) : (
          <QueryStateBoundary
            isLoading={membersQuery.isLoading}
            error={membersQuery.error}
            isEmpty={members.length === 0}
            emptyMessage="Ningún socio coincide con la búsqueda."
            onRetry={() => void membersQuery.refetch()}
          >
            <List component="ul" aria-label="Socios" disablePadding>
              {members.map((member) => {
                const membershipMeta = MEMBERSHIP_STATUS_META[member.membership.status];
                const medicalMeta = MEDICAL_STATUS_META[member.medical.status];
                const isSelected = selected?.id === member.id;

                return (
                  <ListItem key={member.id} disablePadding sx={{ mb: 1 }}>
                    <ListItemButton
                      component="button"
                      type="button"
                      aria-label={`Seleccionar a ${member.name}`}
                      aria-pressed={isSelected}
                      selected={isSelected}
                      onClick={() => selectMember(member)}
                      sx={{
                        alignItems: 'flex-start',
                        gap: 1.5,
                        px: 1.5,
                        py: 1.25,
                        minHeight: 56,
                        borderRadius: 2,
                        border: 1,
                        borderColor: isSelected ? 'primary.main' : 'divider',
                        bgcolor: isSelected
                          ? alpha(color.primaryContainer, 0.12)
                          : color.surfaceContainerLow,
                        transition: theme.transitions.create(['border-color', 'background-color']),
                        '&.Mui-selected': {
                          bgcolor: alpha(color.primaryContainer, 0.12),
                        },
                        '&.Mui-selected:hover': {
                          bgcolor: alpha(color.primaryContainer, 0.18),
                        },
                      }}
                    >
                      <Avatar
                        aria-hidden
                        sx={{
                          width: 40,
                          height: 40,
                          fontSize: 16,
                          fontWeight: 700,
                          color: color.primaryContainer,
                          bgcolor: alpha(color.primaryContainer, 0.14),
                        }}
                      >
                        {initialOf(member.name)}
                      </Avatar>

                      <Box sx={{ minWidth: 0, flexGrow: 1, textAlign: 'left' }}>
                        <Stack
                          direction="row"
                          spacing={0.75}
                          sx={{ alignItems: 'center', minWidth: 0 }}
                        >
                          <Typography
                            variant="subtitle2"
                            noWrap
                            sx={{ fontWeight: 700, lineHeight: 1.3 }}
                          >
                            {member.name}
                          </Typography>
                          {member.memberNumber != null ? (
                            <Chip
                              size="small"
                              variant="outlined"
                              label={`#${member.memberNumber}`}
                              sx={{ flexShrink: 0, fontWeight: 700 }}
                            />
                          ) : null}
                        </Stack>
                        <Typography variant="caption" color="text.secondary" component="p" noWrap>
                          {member.email}
                        </Typography>
                        <Stack
                          direction="row"
                          spacing={0.5}
                          sx={{ flexWrap: 'wrap', rowGap: 0.5, mt: 0.75 }}
                        >
                          <StatusChip label={membershipMeta.label} tone={membershipMeta.tone} />
                          {member.medical.status !== 'none' ? (
                            <StatusChip label={medicalMeta.label} tone={medicalMeta.tone} />
                          ) : null}
                        </Stack>
                      </Box>

                      <MaterialSymbol
                        name={isSelected ? 'check_circle' : 'chevron_right'}
                        size={22}
                      />
                    </ListItemButton>
                  </ListItem>
                );
              })}
            </List>

            {total > PAGE_SIZE ? (
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={1}
                sx={{
                  mt: 2,
                  alignItems: { xs: 'stretch', sm: 'center' },
                  justifyContent: 'space-between',
                }}
              >
                <Typography variant="caption" color="text.secondary">
                  Mostrando {rangeStart}–{rangeEnd} de {total} socios
                </Typography>
                <Pagination
                  count={pageCount}
                  page={page}
                  onChange={(_event, value) => setPage(value)}
                  siblingCount={0}
                  boundaryCount={1}
                  aria-label="Páginas de socios"
                  getItemAriaLabel={(itemType, pageNumber) => {
                    if (itemType === 'previous') return 'Página anterior';
                    if (itemType === 'next') return 'Página siguiente';
                    if (itemType === 'first') return 'Primera página';
                    if (itemType === 'last') return 'Última página';
                    return `Ir a la página ${pageNumber}`;
                  }}
                  sx={{
                    alignSelf: { xs: 'center', sm: 'auto' },
                    '& .MuiPaginationItem-root': { minWidth: 44, height: 44 },
                  }}
                />
              </Stack>
            ) : null}
          </QueryStateBoundary>
        )}
      </Box>
    </>
  );

  const panel = selected ? (
    <MemberPassesPanel member={selected} onGrant={openGrant} />
  ) : (
    <Alert severity="info">Selecciona un socio para ver sus pases.</Alert>
  );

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
        <Box sx={{ minWidth: 0 }}>{memberList}</Box>

        {isDesktop ? <Box sx={{ minWidth: 0 }}>{panel}</Box> : null}
      </Box>

      {!isDesktop ? (
        <BottomSheet
          open={selected !== null && sheetOpen}
          title={selected ? `Pases de ${selected.name}` : 'Pases'}
          onClose={() => setSheetOpen(false)}
        >
          {selected ? <MemberPassesPanel member={selected} onGrant={openGrant} /> : null}
        </BottomSheet>
      ) : null}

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
