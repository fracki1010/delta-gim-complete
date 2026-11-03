import { lazy, Suspense, useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { useNavigate } from 'react-router';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { Toast, type ToastMessage } from '../../../components/ui/Toast';
import { MemberAvatar } from '../../users/components/MemberAvatar';
import { useUsersPage } from '../../users/hooks';
import type { UserSummary } from '../../users/types';
import { MEDICAL_STATUS_META } from '../components/memberStatus';
import { QueryStateBoundary } from '../components/QueryStateBoundary';
import { StatusChip } from '../components/StatusChip';

/** Page sizes reception can pick; the backend caps `limit` at 50. */
const DEFAULT_PAGE_SIZE = 20;
const PAGE_SIZE_OPTIONS = [10, 20, 50] as const;
const SEARCH_DEBOUNCE_MS = 300;

// The scanner pulls in the camera decoder only when reception opens it.
const MemberQrScannerDialog = lazy(() => import('../components/MemberQrScannerDialog'));

/** Wait for typing to settle so each keystroke does not hit the directory. */
function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}

function MemberRow({ member, onOpen }: { member: UserSummary; onOpen: () => void }) {
  const theme = useTheme();
  const { color } = theme.tokens;
  const medicalMeta = MEDICAL_STATUS_META[member.medical.status];

  return (
    <ListItem disablePadding sx={{ mb: 1 }}>
      <ListItemButton
        component="button"
        type="button"
        aria-label={`Abrir ficha de ${member.name}`}
        onClick={onOpen}
        sx={{
          alignItems: 'flex-start',
          gap: 1.5,
          px: 1.5,
          py: 1.25,
          minHeight: 72,
          borderRadius: 2,
          border: 1,
          borderColor: 'divider',
          bgcolor: color.surfaceContainerLow,
          transition: theme.transitions.create(['border-color', 'background-color']),
          '&:hover': {
            borderColor: alpha(color.primaryContainer, 0.6),
            bgcolor: alpha(color.primaryContainer, 0.08),
          },
        }}
      >
        <MemberAvatar name={member.name} src={member.avatarUrl} size={44} sx={{ mt: 0.25 }} />

        <Box sx={{ minWidth: 0, flexGrow: 1, textAlign: 'left' }}>
          <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', minWidth: 0 }}>
            <Typography variant="subtitle2" noWrap sx={{ fontWeight: 700, lineHeight: 1.3 }}>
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

          <Stack direction="row" spacing={0.5} sx={{ flexWrap: 'wrap', rowGap: 0.5, mt: 0.75 }}>
            <StatusChip label={medicalMeta.label} tone={medicalMeta.tone} />
          </Stack>
        </Box>

        <MaterialSymbol name="chevron_right" size={22} />
      </ListItemButton>
    </ListItem>
  );
}

/**
 * Staff client directory. It opens on the first page of members, then lets an
 * operator expand a search that queries the directory server-side. Opening a
 * client hands the detail work to the dedicated profile screen.
 */
export function ClientsPage() {
  const theme = useTheme();
  const { color } = theme.tokens;
  const navigate = useNavigate();

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const debouncedSearch = useDebouncedValue(searchInput.trim(), SEARCH_DEBOUNCE_MS);
  const membersQuery = useUsersPage({
    search: debouncedSearch || undefined,
    roles: ['member'],
    limit: pageSize,
    page,
  });

  const members = membersQuery.data?.users ?? [];
  const isSearching = debouncedSearch.length > 0;

  // `keepPreviousData` holds the last page while the next one loads, so the
  // footer describes the rows currently on screen, not the pending request.
  const total = membersQuery.data?.total ?? 0;
  const currentPage = membersQuery.data?.page ?? page;
  const currentLimit = membersQuery.data?.limit ?? pageSize;
  const firstShown = total === 0 ? 0 : (currentPage - 1) * currentLimit + 1;
  const lastShown = total === 0 ? 0 : Math.min(currentPage * currentLimit, total);
  const hasPrevious = currentPage > 1;
  const hasNext = lastShown < total;

  const changeSearch = (value: string) => {
    setSearchInput(value);
    // A new term is a new result set; never land in the middle of it.
    setPage(1);
  };

  const closeSearch = () => {
    setSearchOpen(false);
    setSearchInput('');
    setPage(1);
  };

  const changePageSize = (value: number) => {
    setPageSize(value);
    setPage(1);
  };

  const openMember = (member: UserSummary) => {
    setScannerOpen(false);
    navigate(`/staff/passes/${member.id}`);
  };

  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="h4" component="h1">
          Clientes
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Socios, ingresos y pases.
        </Typography>
      </Box>

      <Box
        sx={{
          p: 2,
          borderRadius: 3,
          border: 1,
          borderColor: 'divider',
          bgcolor: color.surfaceContainerLow,
        }}
      >
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1.5}
          sx={{ alignItems: 'stretch', justifyContent: 'space-between' }}
        >
          {searchOpen ? (
            <Stack spacing={1.5} sx={{ flexGrow: 1, minWidth: 0 }}>
              <TextField
                label="Buscar un cliente"
                placeholder="Nombre o correo"
                size="small"
                fullWidth
                autoFocus
                value={searchInput}
                onChange={(event) => changeSearch(event.target.value)}
                slotProps={{
                  input: {
                    startAdornment: (
                      <InputAdornment position="start">
                        <MaterialSymbol name="search" size={20} />
                      </InputAdornment>
                    ),
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          aria-label="Cerrar búsqueda"
                          size="small"
                          onClick={closeSearch}
                          sx={{ width: 44, height: 44 }}
                        >
                          <MaterialSymbol name="close" size={18} />
                        </IconButton>
                      </InputAdornment>
                    ),
                  },
                }}
              />
              <Typography variant="caption" color="text.secondary">
                Busca por nombre o correo para encontrar a cualquier cliente.
              </Typography>
            </Stack>
          ) : (
            <Button
              variant="contained"
              size="large"
              startIcon={<MaterialSymbol name="search" size={22} />}
              onClick={() => setSearchOpen(true)}
              sx={{ minHeight: 52, fontSize: '1rem', flexGrow: 1 }}
            >
              Buscar
            </Button>
          )}
          <Button
            variant="outlined"
            size="large"
            startIcon={<MaterialSymbol name="qr_code_scanner" size={22} />}
            onClick={() => setScannerOpen(true)}
            sx={{ minHeight: 52, flexShrink: 0 }}
          >
            Escanear QR
          </Button>
        </Stack>
      </Box>

      <Box>
        <Typography variant="overline" color="text.secondary" component="p" sx={{ mb: 1 }}>
          {isSearching ? 'Resultados de la búsqueda' : 'Directorio de clientes'}
        </Typography>

        <QueryStateBoundary
          isLoading={membersQuery.isLoading}
          error={membersQuery.error}
          isEmpty={members.length === 0}
          emptyMessage={
            isSearching
              ? 'Ningún cliente coincide con la búsqueda.'
              : 'Todavía no hay clientes registrados.'
          }
          onRetry={() => void membersQuery.refetch()}
        >
          <List component="ul" aria-label="Clientes" disablePadding>
            {members.map((member) => (
              <MemberRow
                key={member.id}
                member={member}
                onOpen={() => navigate(`/staff/passes/${member.id}`)}
              />
            ))}
          </List>
        </QueryStateBoundary>

        {members.length > 0 ? (
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.5}
            sx={{
              mt: 2,
              alignItems: { xs: 'stretch', sm: 'center' },
              justifyContent: 'space-between',
            }}
          >
            <Typography variant="body2" color="text.secondary">
              Mostrando {firstShown}–{lastShown} de {total} clientes
            </Typography>

            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <TextField
                select
                label="Por página"
                value={pageSize}
                onChange={(event) => changePageSize(Number(event.target.value))}
                slotProps={{ select: { native: true } }}
                sx={{ minWidth: 132 }}
              >
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </TextField>
              <Button
                variant="outlined"
                onClick={() => setPage(Math.max(1, currentPage - 1))}
                disabled={!hasPrevious}
                sx={{ minHeight: 44 }}
              >
                Anterior
              </Button>
              <Button
                variant="outlined"
                onClick={() => setPage(currentPage + 1)}
                disabled={!hasNext}
                sx={{ minHeight: 44 }}
              >
                Siguiente
              </Button>
            </Stack>
          </Stack>
        ) : null}
      </Box>

      {scannerOpen ? (
        <Suspense fallback={null}>
          <MemberQrScannerDialog
            open
            onClose={() => setScannerOpen(false)}
            onFeedback={setToast}
            onResolved={openMember}
          />
        </Suspense>
      ) : null}

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Stack>
  );
}
