import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { Toast, type ToastMessage } from '../../../components/ui/Toast';
import { ApiError } from '../../../lib/api-client';
import { roleLabel } from '../../auth/roles';
import { useUsers } from '../../users/hooks';
import type { UserSummary } from '../../users/types';
import {
  useCreateInvitation,
  useInvitations,
  useRevokeInvitation,
} from '../../team/hooks';
import {
  INVITABLE_ROLES,
  type InvitableRole,
  type Invitation,
} from '../../team/types';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../components/DataTable';
import { ForbiddenState } from '../components/ForbiddenState';
import { FormDialog } from '../components/FormDialog';
import { QueryStateBoundary } from '../components/QueryStateBoundary';
import { StatusChip } from '../components/StatusChip';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface InviteFormErrors {
  email?: string;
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
  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<InvitableRole>('coach');
  const [inviteErrors, setInviteErrors] = useState<InviteFormErrors>({});
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [pendingRevoke, setPendingRevoke] = useState<Invitation | null>(null);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const invitationsQuery = useInvitations();
  const usersQuery = useUsers({ limit: 50 });
  const createMutation = useCreateInvitation();
  const revokeMutation = useRevokeInvitation();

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
    setRole('coach');
    setInviteErrors({});
    setInviteError(null);
    setInviteOpen(true);
  };

  const submitInvite = async () => {
    const errors: InviteFormErrors = {};
    if (!EMAIL_PATTERN.test(email.trim())) {
      errors.email = 'Enter a valid email address';
    }
    if (!INVITABLE_ROLES.includes(role)) {
      errors.role = 'Choose a role';
    }
    setInviteErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setInviteError(null);
    try {
      await createMutation.mutateAsync({ email: email.trim(), role });
      setInviteOpen(false);
      setToast({ message: 'Invitation sent.', severity: 'success' });
    } catch (error) {
      // Duplicate pending invitations and other failures stay in the dialog.
      setInviteError(messageOf(error, 'Could not send the invitation.'));
    }
  };

  const confirmRevoke = async () => {
    if (!pendingRevoke) return;

    setRevokeError(null);
    try {
      await revokeMutation.mutateAsync(pendingRevoke.id);
      setPendingRevoke(null);
      setToast({ message: 'Invitation revoked.', severity: 'success' });
    } catch (error) {
      setRevokeError(messageOf(error, 'Could not revoke the invitation.'));
    }
  };

  const invitationColumns: readonly DataTableColumn<Invitation>[] = [
    { id: 'email', header: 'Email', render: (invitation) => invitation.email },
    { id: 'role', header: 'Role', render: (invitation) => roleLabel(invitation.role) },
    {
      id: 'status',
      header: 'Status',
      render: (invitation) => (
        <StatusChip
          label={invitation.status}
          tone={invitationTone(invitation.status)}
        />
      ),
    },
    {
      id: 'expires',
      header: 'Expires',
      render: (invitation) => new Date(invitation.expiresAt).toLocaleDateString(),
    },
    {
      id: 'actions',
      header: 'Actions',
      align: 'right',
      render: (invitation) => (
        <Button
          size="small"
          color="error"
          disabled={invitation.status !== 'pending'}
          onClick={() => {
            setRevokeError(null);
            setPendingRevoke(invitation);
          }}
        >
          Revoke
        </Button>
      ),
    },
  ];

  const staffColumns: readonly DataTableColumn<UserSummary>[] = [
    {
      id: 'name',
      header: 'Name',
      render: (user) => (
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {user.name}
        </Typography>
      ),
    },
    { id: 'email', header: 'Email', render: (user) => user.email },
    {
      id: 'roles',
      header: 'Roles',
      render: (user) => user.roles.map((candidate) => roleLabel(candidate)).join(', '),
    },
    {
      id: 'status',
      header: 'Status',
      render: (user) => <StatusChip label={user.status} tone={staffTone(user.status)} />,
    },
  ];

  return (
    <Stack spacing={3}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
        <Box sx={{ flexGrow: 1, minWidth: 220 }}>
          <Typography variant="h4" component="h1">
            Team
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Invite staff by email and review who currently has access.
          </Typography>
        </Box>
        <Button variant="contained" onClick={openInvite}>
          Invite staff
        </Button>
      </Box>

      <Stack spacing={1.5}>
        <Typography variant="h6" component="h2">
          Invitations
        </Typography>
        <QueryStateBoundary
          isLoading={invitationsQuery.isLoading}
          error={invitationsQuery.error}
          onRetry={() => void invitationsQuery.refetch()}
        >
          <DataTable
            label="Invitations"
            columns={invitationColumns}
            rows={invitations}
            getRowKey={(invitation) => invitation.id}
            emptyMessage="No invitations yet."
          />
        </QueryStateBoundary>
      </Stack>

      <Stack spacing={1.5}>
        <Typography variant="h6" component="h2">
          Staff directory
        </Typography>
        <QueryStateBoundary
          isLoading={usersQuery.isLoading}
          error={usersQuery.error}
          onRetry={() => void usersQuery.refetch()}
        >
          <DataTable
            label="Staff directory"
            columns={staffColumns}
            rows={staff}
            getRowKey={(user) => user.id}
            emptyMessage="No staff accounts yet."
          />
        </QueryStateBoundary>
      </Stack>

      <FormDialog
        open={inviteOpen}
        title="Invite staff"
        submitLabel="Send invitation"
        isSubmitting={createMutation.isPending}
        error={inviteError}
        onClose={() => setInviteOpen(false)}
        onSubmit={() => void submitInvite()}
      >
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField
            label="Email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={Boolean(inviteErrors.email)}
            helperText={inviteErrors.email}
            fullWidth
          />
          <TextField
            select
            label="Role"
            value={role}
            onChange={(event) => setRole(event.target.value as InvitableRole)}
            error={Boolean(inviteErrors.role)}
            helperText={inviteErrors.role ?? 'Super admin cannot be invited.'}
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

      <ConfirmDialog
        open={pendingRevoke !== null}
        title="Revoke invitation?"
        description={
          pendingRevoke
            ? `The invitation for ${pendingRevoke.email} will stop granting access.`
            : ''
        }
        confirmLabel="Revoke"
        isSubmitting={revokeMutation.isPending}
        error={revokeError}
        onConfirm={() => void confirmRevoke()}
        onClose={() => setPendingRevoke(null)}
      />

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Stack>
  );
}
