import { useState } from 'react';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { Toast, type ToastMessage } from '../../../components/ui/Toast';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { ApiError } from '../../../lib/api-client';
import { useAuth } from '../../auth/hooks';
import { hasAnyRole, highestRole, isSuperAdmin, roleLabel } from '../../auth/roles';
import type { Role } from '../../auth/types';
import { useUpdateUser, useUsers } from '../../users/hooks';
import type { EditableUserStatus, UserSummary } from '../../users/types';
import { useCreateInvitation, useInvitations, useRevokeInvitation } from '../../team/hooks';
import {
  INVITABLE_ROLES,
  isInvitableRole,
  type InvitableRole,
  type Invitation,
} from '../../team/types';
import { InvitationCardDialog } from '../../team/components/InvitationCardDialog';
import RegistrationShareSheet from '../../team/components/RegistrationShareSheet';
import { AssignRoleDialog } from '../components/AssignRoleDialog';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ForbiddenState } from '../components/ForbiddenState';
import { FormDialog } from '../components/FormDialog';
import { QueryStateBoundary } from '../components/QueryStateBoundary';
import { StatusChip } from '../components/StatusChip';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const INVITATION_STATUS_LABELS: Record<Invitation['status'], string> = {
  pending: 'Pendiente',
  accepted: 'Aceptada',
  revoked: 'Revocada',
  expired: 'Vencida',
};

const USER_STATUS_LABELS: Record<UserSummary['status'], string> = {
  active: 'Activo',
  pending: 'Pendiente',
  disabled: 'Deshabilitado',
};

/** Roles an admin can filter the access roster by. */
type RoleFilter = 'all' | Extract<Role, 'coach' | 'reception' | 'admin'>;

const ROLE_FILTERS: readonly { value: RoleFilter; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'coach', label: 'Coach' },
  { value: 'reception', label: 'Recepción' },
  { value: 'admin', label: 'Admin' },
];

interface InviteFormErrors {
  email?: string;
  name?: string;
  role?: string;
}

function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function invitationTone(status: Invitation['status']): 'success' | 'warning' | 'error' {
  if (status === 'accepted') return 'success';
  if (status === 'pending') return 'warning';
  return 'error';
}

function staffTone(status: UserSummary['status']): 'success' | 'warning' | 'error' {
  if (status === 'active') return 'success';
  if (status === 'pending') return 'warning';
  return 'error';
}

function initialOf(name: string): string {
  return name.trim().charAt(0).toUpperCase() || '?';
}

/** Fixed `dd/mm/aaaa` formatting so the expiry reads the same everywhere. */
function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${date.getFullYear()}`;
}

function staffRoleName(user: UserSummary): string {
  const role = highestRole(user.roles);
  return role ? roleLabel(role) : 'Sin rol';
}

interface KpiCardProps {
  readonly testId: string;
  readonly icon: string;
  readonly label: string;
  readonly value: number;
  readonly hint: string;
}

/** Compact metric card: the number leads, the icon stays quiet. */
function KpiCard({ testId, icon, label, value, hint }: KpiCardProps) {
  const theme = useTheme();
  const { color } = theme.tokens;

  return (
    <Card
      data-testid={testId}
      sx={{ p: { xs: 1.5, sm: 2 }, display: 'flex', flexDirection: 'column' }}
    >
      <Stack
        direction="row"
        spacing={1}
        sx={{ alignItems: 'center', justifyContent: 'space-between' }}
      >
        <Typography
          variant="overline"
          color="text.secondary"
          sx={{
            letterSpacing: '0.06em',
            lineHeight: 1.4,
            fontSize: { xs: '0.65rem', sm: '0.75rem' },
          }}
        >
          {label}
        </Typography>
        <Box
          aria-hidden
          sx={{
            width: 32,
            height: 32,
            display: { xs: 'none', sm: 'grid' },
            flexShrink: 0,
            borderRadius: 2,
            placeItems: 'center',
            color: color.primaryContainer,
            bgcolor: alpha(color.primaryContainer, 0.12),
          }}
        >
          <MaterialSymbol name={icon} size={18} />
        </Box>
      </Stack>
      <Typography
        variant="h4"
        component="p"
        sx={{ lineHeight: 1.1, fontVariantNumeric: 'tabular-nums', mt: 0.25 }}
      >
        {value}
      </Typography>
      <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.3, mt: 0.25 }}>
        {hint}
      </Typography>
    </Card>
  );
}

interface StaffCardProps {
  readonly user: UserSummary;
  readonly currentUserId: string | null;
  readonly onEdit: (user: UserSummary) => void;
}

/** One member of the access roster, with the edit guard folded into the card. */
function StaffCard({ user, currentUserId, onEdit }: StaffCardProps) {
  const theme = useTheme();
  const { color } = theme.tokens;
  const lockedBySuperAdmin = isSuperAdmin(user.roles);
  const isSelf = user.id === currentUserId;
  const lockedReason = lockedBySuperAdmin
    ? 'No se puede editar a un superadministrador'
    : isSelf
      ? 'No puedes editar tu propia cuenta'
      : null;
  const dotColor =
    user.status === 'active'
      ? color.tertiaryContainer
      : user.status === 'pending'
        ? color.primaryContainer
        : color.outline;

  return (
    <Card component="li" sx={{ p: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
        <Box sx={{ position: 'relative', flexShrink: 0 }}>
          <Avatar
            aria-hidden
            sx={{
              width: 44,
              height: 44,
              fontSize: 17,
              fontWeight: 700,
              color: color.primaryContainer,
              bgcolor: alpha(color.primaryContainer, 0.14),
            }}
          >
            {initialOf(user.name)}
          </Avatar>
          <Box
            aria-hidden
            sx={{
              position: 'absolute',
              right: 0,
              bottom: 0,
              width: 12,
              height: 12,
              borderRadius: '50%',
              bgcolor: dotColor,
              border: `2px solid ${color.surfaceContainer}`,
            }}
          />
        </Box>

        <Box sx={{ minWidth: 0, flexGrow: 1 }}>
          <Typography variant="subtitle2" noWrap sx={{ fontWeight: 700, lineHeight: 1.3 }}>
            {user.name}
          </Typography>
          <Typography variant="caption" color="text.secondary" component="p" noWrap>
            {user.email}
          </Typography>
        </Box>

        <StatusChip label={USER_STATUS_LABELS[user.status]} tone={staffTone(user.status)} />
      </Stack>

      <Stack
        direction="row"
        spacing={1}
        sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 1 }}
      >
        <Chip
          size="small"
          label={staffRoleName(user)}
          sx={{
            fontWeight: 700,
            color: color.primaryContainer,
            bgcolor: alpha(color.primaryContainer, 0.12),
          }}
        />

        {lockedReason ? (
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}
          >
            <MaterialSymbol name="lock" size={14} />
            {lockedReason}
          </Typography>
        ) : (
          <Button size="small" variant="outlined" onClick={() => onEdit(user)}>
            Editar permisos
          </Button>
        )}
      </Stack>
    </Card>
  );
}

interface InvitationAccessCardProps {
  readonly invitation: Invitation;
  readonly onOpenCard: (invitation: Invitation) => void;
  readonly onRevoke: (invitation: Invitation) => void;
}

/** Invitation as an actionable credential: open the QR card or revoke access. */
function InvitationAccessCard({ invitation, onOpenCard, onRevoke }: InvitationAccessCardProps) {
  const theme = useTheme();
  const { color } = theme.tokens;

  return (
    <Card component="li" sx={{ p: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
        <Box
          aria-hidden
          sx={{
            width: 44,
            height: 44,
            flexShrink: 0,
            borderRadius: 2,
            display: 'grid',
            placeItems: 'center',
            color: color.secondaryContainer,
            bgcolor: alpha(color.secondaryContainer, 0.12),
          }}
        >
          <MaterialSymbol name="mail" size={22} />
        </Box>

        <Box sx={{ minWidth: 0, flexGrow: 1 }}>
          <Typography variant="subtitle2" noWrap sx={{ fontWeight: 700, lineHeight: 1.3 }}>
            {invitation.email}
          </Typography>
          <Typography variant="caption" color="text.secondary" component="p">
            Rol: {roleLabel(invitation.role)}
          </Typography>
        </Box>

        <StatusChip
          label={INVITATION_STATUS_LABELS[invitation.status]}
          tone={invitationTone(invitation.status)}
        />
      </Stack>

      <Stack
        direction="row"
        spacing={1}
        sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 1 }}
      >
        <Typography variant="caption" color="text.secondary">
          Vence: {formatDate(invitation.expiresAt)}
        </Typography>

        <Stack direction="row" spacing={1}>
          <Button size="small" onClick={() => onOpenCard(invitation)}>
            Tarjeta QR
          </Button>
          <Button
            size="small"
            color="error"
            disabled={invitation.status !== 'pending'}
            onClick={() => onRevoke(invitation)}
          >
            Revocar
          </Button>
        </Stack>
      </Stack>
    </Card>
  );
}

/** Admin team surface: access overview, invitations and the staff directory. */
export function TeamPage() {
  const theme = useTheme();
  const { color } = theme.tokens;
  const { user: actor } = useAuth();
  const [tab, setTab] = useState(0);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<InvitableRole>('coach');
  const [inviteErrors, setInviteErrors] = useState<InviteFormErrors>({});
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [cardInvitation, setCardInvitation] = useState<Invitation | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [pendingRevoke, setPendingRevoke] = useState<Invitation | null>(null);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [editUser, setEditUser] = useState<UserSummary | null>(null);
  const [editRoles, setEditRoles] = useState<InvitableRole[]>([]);
  const [editStatus, setEditStatus] = useState<EditableUserStatus>('active');
  const [editError, setEditError] = useState<string | null>(null);
  const [assignOpen, setAssignOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const invitationsQuery = useInvitations();
  const usersQuery = useUsers({ limit: 50 });
  const createMutation = useCreateInvitation();
  const revokeMutation = useRevokeInvitation();
  const updateMutation = useUpdateUser();
  const currentUserId = actor?.id ?? null;
  // Superadmins pass automatically; the route guards the page for admins too.
  const canManageRoles = hasAnyRole(actor?.roles ?? [], ['admin']);

  const invitations = invitationsQuery.data ?? [];
  const staff = (usersQuery.data ?? []).filter((user) =>
    user.roles.some((candidate) => candidate !== 'member'),
  );

  const activeStaffCount = staff.filter((user) => user.status === 'active').length;
  const pendingInvitationCount = invitations.filter(
    (invitation) => invitation.status === 'pending',
  ).length;
  const distinctRoleCount = new Set(
    staff.flatMap((user) => user.roles.filter((candidate) => candidate !== 'member')),
  ).size;
  const hasActiveFilters = search.trim().length > 0 || roleFilter !== 'all';

  const matchesFilters = (label: string, emailAddress: string, roles: readonly Role[]): boolean => {
    if (roleFilter !== 'all' && !roles.includes(roleFilter)) {
      return false;
    }
    const query = search.trim().toLowerCase();
    if (!query) {
      return true;
    }
    const haystack = [label, emailAddress, ...roles.map((candidate) => roleLabel(candidate))]
      .join(' ')
      .toLowerCase();
    return haystack.includes(query);
  };

  const filteredStaff = staff.filter((user) => matchesFilters(user.name, user.email, user.roles));
  const filteredInvitations = invitations.filter((invitation) =>
    matchesFilters(invitation.name ?? '', invitation.email, [invitation.role]),
  );

  if (isForbidden(invitationsQuery.error) || isForbidden(usersQuery.error)) {
    return (
      <ForbiddenState
        onRetry={() => {
          void invitationsQuery.refetch();
          void usersQuery.refetch();
        }}
      />
    );
  }

  const openInvite = () => {
    setEmail('');
    setName('');
    setRole('coach');
    setInviteErrors({});
    setInviteError(null);
    setInviteOpen(true);
  };

  const submitInvite = async () => {
    const trimmedName = name.trim();
    const errors: InviteFormErrors = {};
    if (!EMAIL_PATTERN.test(email.trim())) {
      errors.email = 'Ingresa un correo electrónico válido';
    }
    if (trimmedName.length > 80) {
      errors.name = 'El nombre no puede superar los 80 caracteres';
    }
    if (!INVITABLE_ROLES.includes(role)) {
      errors.role = 'Elige un rol';
    }
    setInviteErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setInviteError(null);
    try {
      const invitation = await createMutation.mutateAsync({
        email: email.trim(),
        role,
        ...(trimmedName ? { name: trimmedName } : {}),
      });
      setInviteOpen(false);
      setToast({ message: 'Invitación enviada.', severity: 'success' });
      setCardInvitation(invitation);
    } catch (error) {
      // Duplicate pending invitations and other failures stay in the dialog.
      setInviteError(messageOf(error, 'No se pudo enviar la invitación.'));
    }
  };

  const confirmRevoke = async () => {
    if (!pendingRevoke) return;

    setRevokeError(null);
    try {
      await revokeMutation.mutateAsync(pendingRevoke.id);
      setPendingRevoke(null);
      setToast({ message: 'Invitación revocada.', severity: 'success' });
    } catch (error) {
      setRevokeError(messageOf(error, 'No se pudo revocar la invitación.'));
    }
  };

  const openEdit = (user: UserSummary) => {
    setEditUser(user);
    setEditRoles(user.roles.filter(isInvitableRole));
    setEditStatus(user.status === 'disabled' ? 'disabled' : 'active');
    setEditError(null);
  };

  const openAssign = () => {
    setAssignOpen(true);
  };

  /** Close the directory picker before opening the shared role editor. */
  const selectAssignUser = (user: UserSummary) => {
    setAssignOpen(false);
    openEdit(user);
  };

  const submitEdit = async () => {
    if (!editUser) return;

    if (editRoles.length === 0) {
      setEditError('Selecciona al menos un rol.');
      return;
    }

    setEditError(null);
    try {
      await updateMutation.mutateAsync({
        id: editUser.id,
        input: { roles: editRoles, status: editStatus },
      });
      setEditUser(null);
      setToast({ message: 'Usuario actualizado.', severity: 'success' });
    } catch (error) {
      setEditError(messageOf(error, 'No se pudo actualizar el usuario.'));
    }
  };

  const openRevoke = (invitation: Invitation) => {
    setRevokeError(null);
    setPendingRevoke(invitation);
  };

  const staffEmptyMessage = hasActiveFilters
    ? 'Ningún integrante coincide con la búsqueda o el rol.'
    : 'Aún no hay cuentas de personal.';
  const invitationsEmptyMessage = hasActiveFilters
    ? 'Ninguna invitación coincide con la búsqueda o el rol.'
    : 'Aún no hay invitaciones.';

  return (
    <Stack spacing={2}>
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={2}
        sx={{ alignItems: { xs: 'stretch', md: 'flex-end' }, justifyContent: 'space-between' }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Chip
            size="small"
            icon={<MaterialSymbol name="admin_panel_settings" size={16} />}
            label="Gestión de accesos"
            sx={{
              mb: 1,
              fontWeight: 600,
              color: color.primaryContainer,
              bgcolor: alpha(color.primaryContainer, 0.12),
              '& .MuiChip-icon': { color: 'inherit' },
            }}
          />
          <Typography variant="h4" component="h1">
            Equipo y Accesos
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Control de personal, asignación de permisos y credenciales.
          </Typography>
        </Box>

        <Box
          sx={{
            display: 'grid',
            gap: 1,
            gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' },
            minWidth: { md: 420 },
          }}
        >
          <Button
            variant="contained"
            onClick={openInvite}
            startIcon={<MaterialSymbol name="person_add" size={18} />}
          >
            Invitar personal
          </Button>
          {canManageRoles ? (
            <Button
              variant="outlined"
              onClick={openAssign}
              startIcon={<MaterialSymbol name="manage_accounts" size={18} />}
              sx={{ minHeight: 44 }}
            >
              Asignar rol
            </Button>
          ) : null}
          <Button
            variant="outlined"
            onClick={() => setShareOpen(true)}
            startIcon={<MaterialSymbol name="qr_code_2" size={18} />}
          >
            Compartir enlace de registro
          </Button>
        </Box>
      </Stack>

      <Box
        sx={{
          display: 'grid',
          gap: { xs: 1, sm: 2 },
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
        }}
      >
        <KpiCard
          testId="kpi-staff"
          icon="groups"
          label="Staff"
          value={activeStaffCount}
          hint="Cuentas con acceso activo"
        />
        <KpiCard
          testId="kpi-invitations"
          icon="mail"
          label="Invitaciones"
          value={pendingInvitationCount}
          hint="Pendientes de aceptar"
        />
        <KpiCard
          testId="kpi-roles"
          icon="badge"
          label="Roles"
          value={distinctRoleCount}
          hint="Perfiles asignados al staff"
        />
      </Box>

      <Card sx={{ p: 2 }}>
        <Stack spacing={1.5}>
          <TextField
            label="Buscar por nombre, correo o rol"
            placeholder="Nombre, correo o rol"
            size="small"
            fullWidth
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <MaterialSymbol name="search" size={20} />
                  </InputAdornment>
                ),
                endAdornment: search ? (
                  <InputAdornment position="end">
                    <IconButton
                      aria-label="Limpiar búsqueda"
                      size="small"
                      onClick={() => setSearch('')}
                    >
                      <MaterialSymbol name="close" size={18} />
                    </IconButton>
                  </InputAdornment>
                ) : undefined,
              },
            }}
          />

          <ToggleButtonGroup
            exclusive
            size="small"
            value={roleFilter}
            onChange={(_event, value: RoleFilter | null) => {
              if (value) setRoleFilter(value);
            }}
            aria-label="Filtrar por rol"
            sx={{
              flexWrap: 'wrap',
              gap: 1,
              '& .MuiToggleButtonGroup-grouped': {
                border: 1,
                borderColor: 'divider',
                borderRadius: 999,
                px: 1.75,
                textTransform: 'none',
                color: 'text.secondary',
              },
              '& .MuiToggleButtonGroup-grouped:not(:first-of-type)': { ml: 0 },
              '& .MuiToggleButtonGroup-grouped.Mui-selected': {
                borderColor: 'primary.main',
                color: 'primary.main',
                bgcolor: alpha(color.primaryContainer, 0.16),
              },
              '& .MuiToggleButtonGroup-grouped.Mui-selected:hover': {
                bgcolor: alpha(color.primaryContainer, 0.22),
              },
            }}
          >
            {ROLE_FILTERS.map((filter) => (
              <ToggleButton key={filter.value} value={filter.value}>
                {filter.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Stack>
      </Card>

      <Box>
        <Tabs
          value={tab}
          onChange={(_event, value: number) => setTab(value)}
          variant="fullWidth"
          aria-label="Secciones del equipo"
          sx={{ borderBottom: 1, borderColor: 'divider' }}
        >
          <Tab
            id="team-tab-0"
            aria-controls="team-panel-0"
            label={`Equipo activo (${filteredStaff.length})`}
            sx={{ minHeight: 48, textTransform: 'none' }}
          />
          <Tab
            id="team-tab-1"
            aria-controls="team-panel-1"
            label={`Invitaciones (${filteredInvitations.length})`}
            sx={{ minHeight: 48, textTransform: 'none' }}
          />
        </Tabs>

        {tab === 0 ? (
          <Box
            role="tabpanel"
            id="team-panel-0"
            aria-labelledby="team-tab-0"
            tabIndex={0}
            sx={{ mt: 2 }}
          >
            <QueryStateBoundary
              isLoading={usersQuery.isLoading}
              error={usersQuery.error}
              isEmpty={filteredStaff.length === 0}
              emptyMessage={staffEmptyMessage}
              onRetry={() => void usersQuery.refetch()}
            >
              <Box
                component="ul"
                aria-label="Equipo activo"
                sx={{
                  listStyle: 'none',
                  m: 0,
                  p: 0,
                  display: 'grid',
                  gap: 2,
                  gridTemplateColumns: {
                    xs: 'minmax(0, 1fr)',
                    md: 'repeat(2, minmax(0, 1fr))',
                  },
                }}
              >
                {filteredStaff.map((user) => (
                  <StaffCard
                    key={user.id}
                    user={user}
                    currentUserId={currentUserId}
                    onEdit={openEdit}
                  />
                ))}
              </Box>
            </QueryStateBoundary>
          </Box>
        ) : (
          <Box
            role="tabpanel"
            id="team-panel-1"
            aria-labelledby="team-tab-1"
            tabIndex={0}
            sx={{ mt: 2 }}
          >
            <QueryStateBoundary
              isLoading={invitationsQuery.isLoading}
              error={invitationsQuery.error}
              isEmpty={filteredInvitations.length === 0}
              emptyMessage={invitationsEmptyMessage}
              onRetry={() => void invitationsQuery.refetch()}
            >
              <Box
                component="ul"
                aria-label="Invitaciones"
                sx={{
                  listStyle: 'none',
                  m: 0,
                  p: 0,
                  display: 'grid',
                  gap: 2,
                  gridTemplateColumns: {
                    xs: 'minmax(0, 1fr)',
                    md: 'repeat(2, minmax(0, 1fr))',
                  },
                }}
              >
                {filteredInvitations.map((invitation) => (
                  <InvitationAccessCard
                    key={invitation.id}
                    invitation={invitation}
                    onOpenCard={setCardInvitation}
                    onRevoke={openRevoke}
                  />
                ))}
              </Box>
            </QueryStateBoundary>
          </Box>
        )}
      </Box>

      <Card
        component="section"
        aria-label="Políticas de seguridad"
        sx={{ p: 2, display: 'flex', gap: 1.5, alignItems: 'flex-start' }}
      >
        <Box
          aria-hidden
          sx={{
            width: 36,
            height: 36,
            flexShrink: 0,
            borderRadius: 2,
            display: 'grid',
            placeItems: 'center',
            color: color.tertiaryContainer,
            bgcolor: alpha(color.tertiaryContainer, 0.1),
          }}
        >
          <MaterialSymbol name="shield" size={20} />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="subtitle2" component="h2" sx={{ fontWeight: 700 }}>
            Políticas de seguridad
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
            Revocar una invitación elimina el acceso asociado de inmediato. Las cuentas
            deshabilitadas no pueden iniciar sesión y los superadministradores no se editan desde
            este panel.
          </Typography>
        </Box>
      </Card>

      <AssignRoleDialog
        open={assignOpen && canManageRoles}
        currentUserId={currentUserId}
        onClose={() => setAssignOpen(false)}
        onSelect={selectAssignUser}
      />

      <FormDialog
        open={inviteOpen}
        title="Invitar personal"
        submitLabel="Enviar invitación"
        isSubmitting={createMutation.isPending}
        error={inviteError}
        onClose={() => setInviteOpen(false)}
        onSubmit={() => void submitInvite()}
      >
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField
            label="Correo"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={Boolean(inviteErrors.email)}
            helperText={inviteErrors.email}
            fullWidth
          />
          <TextField
            label="Nombre"
            value={name}
            onChange={(event) => setName(event.target.value)}
            error={Boolean(inviteErrors.name)}
            helperText={inviteErrors.name ?? 'Opcional. Personaliza la tarjeta de invitación.'}
            fullWidth
          />
          <TextField
            select
            label="Rol"
            value={role}
            onChange={(event) => setRole(event.target.value as InvitableRole)}
            error={Boolean(inviteErrors.role)}
            helperText={inviteErrors.role ?? 'No se puede invitar a un superadministrador.'}
            fullWidth
          >
            {INVITABLE_ROLES.map((candidate) => (
              <MenuItem key={candidate} value={candidate}>
                {roleLabel(candidate)}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
      </FormDialog>

      <FormDialog
        open={editUser !== null}
        title={editUser ? `Editar a ${editUser.name}` : 'Editar usuario'}
        submitLabel="Guardar cambios"
        isSubmitting={updateMutation.isPending}
        error={editError}
        onClose={() => setEditUser(null)}
        onSubmit={() => void submitEdit()}
      >
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField
            select
            slotProps={{ select: { multiple: true } }}
            label="Roles"
            value={editRoles}
            onChange={(event) => {
              const value = event.target.value;
              setEditRoles((Array.isArray(value) ? value : [value]) as InvitableRole[]);
            }}
            helperText="No se puede asignar el rol de superadministrador."
            fullWidth
          >
            {INVITABLE_ROLES.map((candidate) => (
              <MenuItem key={candidate} value={candidate}>
                {roleLabel(candidate)}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            label="Estado"
            value={editStatus}
            onChange={(event) => setEditStatus(event.target.value as EditableUserStatus)}
            helperText="Las cuentas deshabilitadas no pueden iniciar sesión."
            fullWidth
          >
            <MenuItem value="active">Activo</MenuItem>
            <MenuItem value="disabled">Deshabilitado</MenuItem>
          </TextField>
        </Stack>
      </FormDialog>

      <ConfirmDialog
        open={pendingRevoke !== null}
        title="¿Revocar invitación?"
        description={
          pendingRevoke ? `La invitación para ${pendingRevoke.email} dejará de otorgar acceso.` : ''
        }
        confirmLabel="Revocar"
        isSubmitting={revokeMutation.isPending}
        error={revokeError}
        onConfirm={() => void confirmRevoke()}
        onClose={() => setPendingRevoke(null)}
      />

      <InvitationCardDialog invitation={cardInvitation} onClose={() => setCardInvitation(null)} />

      <RegistrationShareSheet open={shareOpen} onClose={() => setShareOpen(false)} />

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Stack>
  );
}
