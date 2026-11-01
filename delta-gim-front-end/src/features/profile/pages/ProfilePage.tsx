import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Divider from '@mui/material/Divider';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import { useNavigate } from 'react-router';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { memberContentMaxWidth } from '../../../layouts/memberContent';
import { useAuth } from '../../auth/hooks';
import { roleLabel } from '../../auth/roles';
import { CreditBalanceTile } from '../../passes/components/CreditBalanceTile';
import { CreditHistory } from '../../passes/components/CreditHistory';
import { PassList } from '../../passes/components/PassList';
import { useMyPassHistory, useMyPasses } from '../../passes/hooks';
import { formatPassInstant } from '../../passes/lib/format';

function initialOf(name: string): string {
  return name.trim().charAt(0).toUpperCase() || '?';
}

function activePassLabel(count: number): string {
  return count === 1 ? 'pase activo' : 'pases activos';
}

function LoadingState({ label }: { readonly label: string }) {
  return (
    <Stack role="status" spacing={1.5} sx={{ py: 2, alignItems: 'center', textAlign: 'center' }}>
      <CircularProgress size={24} />
      <Typography variant="body2" color="text.secondary">
        {label}
      </Typography>
    </Stack>
  );
}

/** Perfil: identity, credit balance, passes and the credit movement timeline. */
export function ProfilePage() {
  const theme = useTheme();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const passesQuery = useMyPasses();
  const historyQuery = useMyPassHistory();

  const summary = passesQuery.data?.summary;

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  if (!user) {
    return null;
  }

  return (
    <Box
      sx={{
        px: { xs: 2, md: 4 },
        py: 2,
        mx: 'auto',
        maxWidth: memberContentMaxWidth,
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
      }}
    >
      <Box>
        <Typography variant="h5" component="h1">
          Perfil
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Tu cuenta, tus créditos y tus pases.
        </Typography>
      </Box>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) minmax(0, 1fr)' },
          alignItems: 'start',
          gap: 2,
        }}
      >
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <Paper
            data-testid="profile-identity"
            elevation={0}
            sx={{
              p: 2.5,
              borderRadius: 3,
              bgcolor: theme.tokens.color.surfaceContainer,
              border: 1,
              borderColor: 'divider',
            }}
          >
            <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
              <Avatar
                src={user.avatarUrl ?? undefined}
                alt=""
                sx={{
                  width: 56,
                  height: 56,
                  bgcolor: 'primary.main',
                  color: 'primary.contrastText',
                  fontWeight: 700,
                }}
              >
                {initialOf(user.displayName)}
              </Avatar>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="h6" component="h2" noWrap>
                  {user.displayName}
                </Typography>
                {user.memberNumber != null ? (
                  <Typography variant="body2" color="text.secondary">
                    #{user.memberNumber}
                  </Typography>
                ) : null}
                <Typography variant="body2" color="text.secondary" noWrap>
                  {user.email}
                </Typography>
                <Stack
                  direction="row"
                  spacing={0.5}
                  sx={{ mt: 1, flexWrap: 'wrap', rowGap: 0.5 }}
                  aria-label="Roles de la cuenta"
                >
                  {user.roles.map((role) => (
                    <Chip key={role} size="small" variant="outlined" label={roleLabel(role)} />
                  ))}
                </Stack>
              </Box>
            </Stack>
          </Paper>

          <Paper
            data-testid="profile-credits"
            elevation={0}
            component="section"
            aria-labelledby="profile-credits-title"
            sx={{
              p: 2.5,
              borderRadius: 3,
              bgcolor: theme.tokens.color.surfaceContainerLow,
              border: 1,
              borderColor: 'divider',
            }}
          >
            <Stack direction="row" spacing={1} sx={{ mb: 1.5, alignItems: 'center' }}>
              <MaterialSymbol name="confirmation_number" size={22} />
              <Typography id="profile-credits-title" variant="h6" component="h2">
                Créditos
              </Typography>
            </Stack>

            {passesQuery.isPending ? (
              <LoadingState label="Cargando créditos…" />
            ) : passesQuery.isError ? (
              <Typography variant="body2" color="text.secondary">
                No disponible.
              </Typography>
            ) : (
              <Stack spacing={2}>
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
                    gap: 1.5,
                  }}
                >
                  <CreditBalanceTile
                    kind="general"
                    value={summary?.generalCredits ?? 0}
                    testId="profile-credit-general"
                  />
                  <CreditBalanceTile
                    kind="personal"
                    value={summary?.personalCredits ?? 0}
                    testId="profile-credit-personal"
                  />
                </Box>

                <Divider />

                <Stack
                  direction={{ xs: 'column', sm: 'row' }}
                  spacing={2}
                  divider={
                    <Divider
                      orientation="vertical"
                      flexItem
                      sx={{ display: { xs: 'none', sm: 'block' } }}
                    />
                  }
                >
                  <Box>
                    <Typography variant="h6" component="p">
                      {summary?.availableCredits ?? 0}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      créditos disponibles
                    </Typography>
                  </Box>
                  <Box>
                    <Typography variant="h6" component="p">
                      {summary?.activePasses ?? 0}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {activePassLabel(summary?.activePasses ?? 0)}
                    </Typography>
                  </Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="subtitle2" component="p">
                      {summary?.nextExpiresAt
                        ? formatPassInstant(summary.nextExpiresAt)
                        : 'Sin vencimiento'}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Próximo vencimiento
                    </Typography>
                  </Box>
                </Stack>
              </Stack>
            )}
          </Paper>

          <Box component="section" aria-labelledby="profile-passes-title">
            <Typography id="profile-passes-title" variant="h6" component="h2" sx={{ mb: 1 }}>
              Pases
            </Typography>
            {passesQuery.isPending ? (
              <LoadingState label="Cargando pases…" />
            ) : passesQuery.isError ? (
              <Alert
                severity="error"
                action={
                  <Button color="inherit" size="small" onClick={() => void passesQuery.refetch()}>
                    Reintentar
                  </Button>
                }
              >
                No pudimos cargar tus pases.
              </Alert>
            ) : (
              <PassList
                passes={passesQuery.data?.passes ?? []}
                emptyMessage="Aún no tienes pases. Pídelos en recepción."
              />
            )}
          </Box>
        </Box>

        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <Box component="section" aria-labelledby="profile-movements-title">
            <Typography id="profile-movements-title" variant="h6" component="h2" sx={{ mb: 1 }}>
              Movimientos
            </Typography>
            {historyQuery.isPending ? (
              <LoadingState label="Cargando movimientos…" />
            ) : historyQuery.isError ? (
              <Alert
                severity="error"
                action={
                  <Button color="inherit" size="small" onClick={() => void historyQuery.refetch()}>
                    Reintentar
                  </Button>
                }
              >
                No pudimos cargar tus movimientos.
              </Alert>
            ) : (
              <CreditHistory
                movements={historyQuery.data ?? []}
                emptyMessage="Aún no tienes movimientos. Tus créditos otorgados y usados aparecerán aquí."
              />
            )}
          </Box>
        </Box>
      </Box>

      <Paper
        elevation={0}
        sx={{
          p: 2,
          borderRadius: 3,
          bgcolor: theme.tokens.color.surfaceContainerLow,
          border: 1,
          borderColor: 'divider',
        }}
      >
        <Stack
          direction="row"
          spacing={1.5}
          sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}
        >
          <Box>
            <Typography variant="subtitle2" component="p">
              Sesión
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Cerrá tu sesión en este dispositivo.
            </Typography>
          </Box>
          <Button
            color="inherit"
            startIcon={<MaterialSymbol name="logout" size={18} />}
            onClick={() => void handleLogout()}
          >
            Cerrar sesión
          </Button>
        </Stack>
      </Paper>
    </Box>
  );
}
