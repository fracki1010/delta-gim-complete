import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { Toast, type ToastMessage } from '../../../components/ui/Toast';
import { ApiError } from '../../../lib/api-client';
import { useAuth } from '../../auth/hooks';
import { isSuperAdmin, roleLabel } from '../../auth/roles';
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
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../components/DataTable';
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

/** Admin team surface: invitations and the current staff directory. */
export function TeamPage() {
  const { user: actor } = useAuth();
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
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const invitationsQuery = useInvitations();
  const usersQuery = useUsers({ limit: 50 });
  const createMutation = useCreateInvitation();
  const revokeMutation = useRevokeInvitation();
  const updateMutation = useUpdateUser();
  const currentUserId = actor?.id ?? null;

  const invitations = invitationsQuery.data ?? [];
  const staff = (usersQuery.data ?? []).filter((user) =>
    user.roles.some((candidate) => candidate !== 'member'),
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

  const invitationColumns: readonly DataTableColumn<Invitation>[] = [
    { id: 'email', header: 'Correo', render: (invitation) => invitation.email },
    { id: 'role', header: 'Rol', render: (invitation) => roleLabel(invitation.role) },
    {
      id: 'status',
      header: 'Estado',
      render: (invitation) => (
        <StatusChip
          label={INVITATION_STATUS_LABELS[invitation.status]}
          tone={invitationTone(invitation.status)}
        />
      ),
    },
    {
      id: 'expires',
      header: 'Vence',
      render: (invitation) => new Date(invitation.expiresAt).toLocaleDateString('es-AR'),
    },
    {
      id: 'actions',
      header: 'Acciones',
      align: 'right',
      render: (invitation) => (
        <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
          <Button size="small" onClick={() => setCardInvitation(invitation)}>
            Tarjeta
          </Button>
          <Button
            size="small"
            color="error"
            disabled={invitation.status !== 'pending'}
            onClick={() => {
              setRevokeError(null);
              setPendingRevoke(invitation);
            }}
          >
            Revocar
          </Button>
        </Stack>
      ),
    },
  ];

  const staffColumns: readonly DataTableColumn<UserSummary>[] = [
    {
      id: 'name',
      header: 'Nombre',
      render: (user) => (
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {user.name}
        </Typography>
      ),
    },
    { id: 'email', header: 'Correo', render: (user) => user.email },
    {
      id: 'roles',
      header: 'Roles',
      render: (user) => user.roles.map((candidate) => roleLabel(candidate)).join(', '),
    },
    {
      id: 'status',
      header: 'Estado',
      render: (user) => (
        <StatusChip label={USER_STATUS_LABELS[user.status]} tone={staffTone(user.status)} />
      ),
    },
    {
      id: 'actions',
      header: 'Acciones',
      align: 'right',
      render: (user) => {
        if (isSuperAdmin(user.roles)) {
          return (
            <Typography variant="caption" color="text.secondary">
              No se puede editar a un superadministrador
            </Typography>
          );
        }
        if (user.id === currentUserId) {
          return (
            <Typography variant="caption" color="text.secondary">
              No puedes editar tu propia cuenta
            </Typography>
          );
        }
        return (
          <Button size="small" onClick={() => openEdit(user)}>
            Editar
          </Button>
        );
      },
    },
  ];

  return (
    <Stack spacing={3}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
        <Box sx={{ flexGrow: 1, minWidth: 220 }}>
          <Typography variant="h4" component="h1">
            Equipo
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Invita al personal por correo y revisa quién tiene acceso actualmente.
          </Typography>
        </Box>
        <Button variant="contained" onClick={openInvite}>
          Invitar personal
        </Button>
        <Button variant="outlined" onClick={() => setShareOpen(true)}>
          Compartir registro
        </Button>
      </Box>

      <Box
        sx={{
          display: 'grid',
          gap: 3,
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'repeat(2, minmax(0, 1fr))' },
          alignItems: 'start',
        }}
      >
        <Stack spacing={1.5} sx={{ minWidth: 0 }}>
          <Typography variant="h6" component="h2">
            Invitaciones
          </Typography>
          <QueryStateBoundary
            isLoading={invitationsQuery.isLoading}
            error={invitationsQuery.error}
            onRetry={() => void invitationsQuery.refetch()}
          >
            <DataTable
              label="Invitaciones"
              columns={invitationColumns}
              rows={invitations}
              getRowKey={(invitation) => invitation.id}
              emptyMessage="Aún no hay invitaciones."
            />
          </QueryStateBoundary>
        </Stack>

        <Stack spacing={1.5} sx={{ minWidth: 0 }}>
          <Typography variant="h6" component="h2">
            Directorio del personal
          </Typography>
          <QueryStateBoundary
            isLoading={usersQuery.isLoading}
            error={usersQuery.error}
            onRetry={() => void usersQuery.refetch()}
          >
            <DataTable
              label="Directorio del personal"
              columns={staffColumns}
              rows={staff}
              getRowKey={(user) => user.id}
              emptyMessage="Aún no hay cuentas de personal."
            />
          </QueryStateBoundary>
        </Stack>
      </Box>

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
