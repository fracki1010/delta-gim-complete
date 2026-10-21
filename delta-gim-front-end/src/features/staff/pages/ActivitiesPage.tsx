import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormControlLabel from '@mui/material/FormControlLabel';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { Toast, type ToastMessage } from '../../../components/ui/Toast';
import {
  useActivities,
  useCreateActivity,
  useDeactivateActivity,
  useUpdateActivity,
} from '../../activities/hooks';
import type { Activity, ActivityCategory } from '../../activities/types';
import {
  ACTIVITY_CATEGORIES,
  EMPTY_ACTIVITY_FORM,
  toActivityFormValues,
  toActivityInput,
  validateActivityForm,
  type ActivityFormErrors,
  type ActivityFormValues,
} from '../../activities/validation';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../components/DataTable';
import { FormDialog } from '../components/FormDialog';
import { QueryStateBoundary } from '../components/QueryStateBoundary';
import { StatusChip } from '../components/StatusChip';

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** Admin activity catalog: list active/inactive templates and manage them. */
export function ActivitiesPage() {
  const [includeInactive, setIncludeInactive] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Activity | null>(null);
  const [formValues, setFormValues] = useState<ActivityFormValues>(EMPTY_ACTIVITY_FORM);
  const [formErrors, setFormErrors] = useState<ActivityFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingDeactivate, setPendingDeactivate] = useState<Activity | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const activitiesQuery = useActivities(includeInactive);
  const createMutation = useCreateActivity();
  const updateMutation = useUpdateActivity();
  const deactivateMutation = useDeactivateActivity();
  const activities = activitiesQuery.data ?? [];

  const openCreate = () => {
    setEditing(null);
    setFormValues(EMPTY_ACTIVITY_FORM);
    setFormErrors({});
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (activity: Activity) => {
    setEditing(activity);
    setFormValues(toActivityFormValues(activity));
    setFormErrors({});
    setFormError(null);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setFormError(null);
  };

  const submitForm = async () => {
    const errors = validateActivityForm(formValues);
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setFormError(null);
    try {
      if (editing) {
        await updateMutation.mutateAsync({ id: editing.id, input: toActivityInput(formValues) });
      } else {
        await createMutation.mutateAsync(toActivityInput(formValues));
      }
      setFormOpen(false);
      setToast({
        message: editing ? 'Activity updated.' : 'Activity created.',
        severity: 'success',
      });
    } catch (error) {
      // Keep the dialog open so the entered values survive the failure.
      setFormError(messageOf(error, 'Could not save the activity.'));
    }
  };

  const confirmDeactivate = async () => {
    if (!pendingDeactivate) {
      return;
    }

    setConfirmError(null);
    try {
      await deactivateMutation.mutateAsync(pendingDeactivate.id);
      setPendingDeactivate(null);
      setToast({ message: 'Activity deactivated.', severity: 'success' });
    } catch (error) {
      setConfirmError(messageOf(error, 'Could not deactivate the activity.'));
    }
  };

  const columns: readonly DataTableColumn<Activity>[] = [
    {
      id: 'name',
      header: 'Name',
      render: (activity) => (
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {activity.name}
        </Typography>
      ),
    },
    { id: 'category', header: 'Category', render: (activity) => activity.category },
    {
      id: 'duration',
      header: 'Duration',
      align: 'right',
      render: (activity) => `${activity.durationMinutes} min`,
    },
    {
      id: 'capacity',
      header: 'Capacity',
      align: 'right',
      render: (activity) => activity.defaultCapacity,
    },
    {
      id: 'status',
      header: 'Status',
      render: (activity) => (
        <StatusChip
          label={activity.isActive ? 'Active' : 'Inactive'}
          tone={activity.isActive ? 'success' : 'default'}
        />
      ),
    },
    {
      id: 'actions',
      header: 'Actions',
      align: 'right',
      render: (activity) => (
        <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
          <Button size="small" onClick={() => openEdit(activity)}>
            Edit
          </Button>
          <Button
            size="small"
            color="error"
            disabled={!activity.isActive}
            onClick={() => {
              setConfirmError(null);
              setPendingDeactivate(activity);
            }}
          >
            Deactivate
          </Button>
        </Stack>
      ),
    },
  ];

  return (
    <Stack spacing={2}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
        <Box sx={{ flexGrow: 1, minWidth: 200 }}>
          <Typography variant="h4" component="h1">
            Activities
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Create and maintain the templates members book from.
          </Typography>
        </Box>
        <FormControlLabel
          control={
            <Switch
              checked={includeInactive}
              onChange={(event) => setIncludeInactive(event.target.checked)}
            />
          }
          label="Show inactive"
        />
        <Button variant="contained" onClick={openCreate}>
          New activity
        </Button>
      </Box>

      <QueryStateBoundary
        isLoading={activitiesQuery.isLoading}
        error={activitiesQuery.error}
        onRetry={() => void activitiesQuery.refetch()}
      >
        <DataTable
          label="Activity catalog"
          columns={columns}
          rows={activities}
          getRowKey={(activity) => activity.id}
          emptyMessage={
            includeInactive ? 'No activities yet.' : 'No active activities. Create one to start.'
          }
        />
      </QueryStateBoundary>

      <FormDialog
        open={formOpen}
        title={editing ? 'Edit activity' : 'New activity'}
        submitLabel={editing ? 'Save changes' : 'Create activity'}
        isSubmitting={createMutation.isPending || updateMutation.isPending}
        error={formError}
        onClose={closeForm}
        onSubmit={() => void submitForm()}
      >
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField
            label="Name"
            value={formValues.name}
            onChange={(event) =>
              setFormValues((current) => ({ ...current, name: event.target.value }))
            }
            error={Boolean(formErrors.name)}
            helperText={formErrors.name}
            fullWidth
          />
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
            <TextField
              select
              label="Category"
              value={formValues.category}
              onChange={(event) =>
                setFormValues((current) => ({
                  ...current,
                  category: event.target.value as ActivityCategory,
                }))
              }
              error={Boolean(formErrors.category)}
              helperText={formErrors.category}
              fullWidth
            >
              {ACTIVITY_CATEGORIES.map((category) => (
                <MenuItem key={category} value={category}>
                  {category}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Color"
              value={formValues.color}
              onChange={(event) =>
                setFormValues((current) => ({ ...current, color: event.target.value }))
              }
              error={Boolean(formErrors.color)}
              helperText={formErrors.color ?? 'Hex color, for example #FF6B00'}
              fullWidth
            />
            <TextField
              label="Duration (minutes)"
              type="number"
              value={formValues.durationMinutes}
              onChange={(event) =>
                setFormValues((current) => ({ ...current, durationMinutes: event.target.value }))
              }
              error={Boolean(formErrors.durationMinutes)}
              helperText={formErrors.durationMinutes}
              fullWidth
            />
            <TextField
              label="Capacity"
              type="number"
              value={formValues.defaultCapacity}
              onChange={(event) =>
                setFormValues((current) => ({ ...current, defaultCapacity: event.target.value }))
              }
              error={Boolean(formErrors.defaultCapacity)}
              helperText={formErrors.defaultCapacity}
              fullWidth
            />
            <TextField
              label="Location"
              value={formValues.location}
              onChange={(event) =>
                setFormValues((current) => ({ ...current, location: event.target.value }))
              }
              fullWidth
            />
            <TextField
              label="Zone"
              value={formValues.zone}
              onChange={(event) =>
                setFormValues((current) => ({ ...current, zone: event.target.value }))
              }
              fullWidth
            />
            <TextField
              label="Icon"
              value={formValues.icon}
              onChange={(event) =>
                setFormValues((current) => ({ ...current, icon: event.target.value }))
              }
              helperText="Material Symbols name"
              fullWidth
            />
          </Box>
        </Stack>
      </FormDialog>

      <ConfirmDialog
        open={pendingDeactivate !== null}
        title="Deactivate activity?"
        description={
          pendingDeactivate
            ? `"${pendingDeactivate.name}" stays available for existing sessions but will no longer appear in the member catalog.`
            : ''
        }
        confirmLabel="Deactivate"
        isSubmitting={deactivateMutation.isPending}
        error={confirmError}
        onConfirm={() => void confirmDeactivate()}
        onClose={() => setPendingDeactivate(null)}
      />

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Stack>
  );
}
