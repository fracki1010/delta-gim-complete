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

const CATEGORY_LABELS: Record<ActivityCategory, string> = {
  cross: 'Cross',
  cycle: 'Cycle',
  other: 'Otras',
};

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
        message: editing ? 'Actividad actualizada.' : 'Actividad creada.',
        severity: 'success',
      });
    } catch (error) {
      // Keep the dialog open so the entered values survive the failure.
      setFormError(messageOf(error, 'No se pudo guardar la actividad.'));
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
      setToast({ message: 'Actividad desactivada.', severity: 'success' });
    } catch (error) {
      setConfirmError(messageOf(error, 'No se pudo desactivar la actividad.'));
    }
  };

  const columns: readonly DataTableColumn<Activity>[] = [
    {
      id: 'name',
      header: 'Nombre',
      render: (activity) => (
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {activity.name}
        </Typography>
      ),
    },
    {
      id: 'category',
      header: 'Categoría',
      render: (activity) => CATEGORY_LABELS[activity.category],
    },
    {
      id: 'duration',
      header: 'Duración',
      align: 'right',
      render: (activity) => `${activity.durationMinutes} min`,
    },
    {
      id: 'capacity',
      header: 'Capacidad',
      align: 'right',
      render: (activity) => activity.defaultCapacity,
    },
    {
      id: 'status',
      header: 'Estado',
      render: (activity) => (
        <StatusChip
          label={activity.isActive ? 'Activa' : 'Inactiva'}
          tone={activity.isActive ? 'success' : 'default'}
        />
      ),
    },
    {
      id: 'actions',
      header: 'Acciones',
      align: 'right',
      render: (activity) => (
        <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
          <Button size="small" onClick={() => openEdit(activity)}>
            Editar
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
            Desactivar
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
            Actividades
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Crea y mantén las plantillas desde las que reservan los socios.
          </Typography>
        </Box>
        <FormControlLabel
          control={
            <Switch
              checked={includeInactive}
              onChange={(event) => setIncludeInactive(event.target.checked)}
            />
          }
          label="Mostrar inactivas"
        />
        <Button variant="contained" onClick={openCreate}>
          Nueva actividad
        </Button>
      </Box>

      <QueryStateBoundary
        isLoading={activitiesQuery.isLoading}
        error={activitiesQuery.error}
        onRetry={() => void activitiesQuery.refetch()}
      >
        <DataTable
          label="Catálogo de actividades"
          columns={columns}
          rows={activities}
          getRowKey={(activity) => activity.id}
          emptyMessage={
            includeInactive
              ? 'Aún no hay actividades.'
              : 'No hay actividades activas. Crea una para empezar.'
          }
        />
      </QueryStateBoundary>

      <FormDialog
        open={formOpen}
        title={editing ? 'Editar actividad' : 'Nueva actividad'}
        submitLabel={editing ? 'Guardar cambios' : 'Crear actividad'}
        isSubmitting={createMutation.isPending || updateMutation.isPending}
        error={formError}
        onClose={closeForm}
        onSubmit={() => void submitForm()}
      >
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField
            label="Nombre"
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
              label="Categoría"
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
                  {CATEGORY_LABELS[category]}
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
              helperText={formErrors.color ?? 'Color hexadecimal, por ejemplo #FF6B00'}
              fullWidth
            />
            <TextField
              label="Duración (minutos)"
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
              label="Capacidad"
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
              label="Ubicación"
              value={formValues.location}
              onChange={(event) =>
                setFormValues((current) => ({ ...current, location: event.target.value }))
              }
              fullWidth
            />
            <TextField
              label="Zona"
              value={formValues.zone}
              onChange={(event) =>
                setFormValues((current) => ({ ...current, zone: event.target.value }))
              }
              fullWidth
            />
            <TextField
              label="Ícono"
              value={formValues.icon}
              onChange={(event) =>
                setFormValues((current) => ({ ...current, icon: event.target.value }))
              }
              helperText="Nombre en Material Symbols"
              fullWidth
            />
          </Box>
        </Stack>
      </FormDialog>

      <ConfirmDialog
        open={pendingDeactivate !== null}
        title="¿Desactivar actividad?"
        description={
          pendingDeactivate
            ? `"${pendingDeactivate.name}" seguirá disponible para las sesiones existentes, pero dejará de aparecer en el catálogo para socios.`
            : ''
        }
        confirmLabel="Desactivar"
        isSubmitting={deactivateMutation.isPending}
        error={confirmError}
        onConfirm={() => void confirmDeactivate()}
        onClose={() => setPendingDeactivate(null)}
      />

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Stack>
  );
}
