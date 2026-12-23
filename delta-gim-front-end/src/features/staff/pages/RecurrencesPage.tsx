import { useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useNavigate } from 'react-router';
import { MaterialSymbol } from '../../../components/ui/MaterialSymbol';
import { Toast, type ToastMessage } from '../../../components/ui/Toast';
import { useActivities } from '../../activities/hooks';
import type { SessionRuleUpdateInput } from '../../sessions/api';
import {
  useDeactivateSessionRule,
  useDeleteSessionRule,
  useSessionRules,
  useUpdateSessionRule,
} from '../../sessions/hooks';
import type { SessionRule } from '../../sessions/types';
import { useUsers } from '../../users/hooks';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { RuleEditDialog } from '../components/RuleEditDialog';
import { formatDayShort } from '../lib/agenda';
import { messageOf, weekdaysLabel } from '../components/SchedulePresentation';

/** Active recurrence rules: stop, edit or delete them. Admin only; reached from the Agenda. */
export function RecurrencesPage() {
  const navigate = useNavigate();
  const activitiesQuery = useActivities(true);
  const coachesQuery = useUsers({ roles: ['coach'], limit: 50 });
  const activities = useMemo(
    () => new Map((activitiesQuery.data ?? []).map((activity) => [activity.id, activity])),
    [activitiesQuery.data],
  );
  const rulesQuery = useSessionRules({ enabled: true });
  const deactivateRuleMutation = useDeactivateSessionRule();
  const deleteRuleMutation = useDeleteSessionRule();
  const updateRuleMutation = useUpdateSessionRule();

  const [ruleTarget, setRuleTarget] = useState<SessionRule | null>(null);
  const [ruleError, setRuleError] = useState<string | null>(null);
  const [deleteRuleTarget, setDeleteRuleTarget] = useState<SessionRule | null>(null);
  const [deleteRuleError, setDeleteRuleError] = useState<string | null>(null);
  const [ruleEditTarget, setRuleEditTarget] = useState<SessionRule | null>(null);
  const [ruleEditError, setRuleEditError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const closeDeactivateRule = () => {
    setRuleTarget(null);
    setRuleError(null);
  };

  /** Stopping a rule keeps the sessions already materialized; it only stops future ones. */
  const submitDeactivateRule = async () => {
    if (!ruleTarget) return;

    setRuleError(null);
    try {
      await deactivateRuleMutation.mutateAsync(ruleTarget.id);
      setRuleTarget(null);
      setToast({ message: 'Recurrencia detenida.', severity: 'success' });
    } catch (error) {
      setRuleError(messageOf(error, 'No se pudo detener la recurrencia.'));
    }
  };

  const closeRuleEdit = () => {
    setRuleEditTarget(null);
    setRuleEditError(null);
  };

  /** Template edits apply to future occurrences; a time change cancels booked ones. */
  const submitRuleEdit = async (input: SessionRuleUpdateInput) => {
    if (!ruleEditTarget) return;

    setRuleEditError(null);
    try {
      await updateRuleMutation.mutateAsync({ id: ruleEditTarget.id, input });
      closeRuleEdit();
      setToast({ message: 'Recurrencia actualizada.', severity: 'success' });
    } catch (error) {
      setRuleEditError(messageOf(error, 'No se pudo actualizar la recurrencia.'));
    }
  };

  const closeDeleteRule = () => {
    setDeleteRuleTarget(null);
    setDeleteRuleError(null);
  };

  /** Deleting a rule also cancels its future occurrences with the usual cascade. */
  const submitDeleteRule = async () => {
    if (!deleteRuleTarget) return;

    setDeleteRuleError(null);
    try {
      const result = await deleteRuleMutation.mutateAsync(deleteRuleTarget.id);
      setDeleteRuleTarget(null);
      setToast({
        message:
          result.deleted > 0
            ? `Recurrencia eliminada. ${result.deleted} ${
                result.deleted === 1 ? 'clase cancelada' : 'clases canceladas'
              }.`
            : 'Recurrencia eliminada.',
        severity: 'success',
      });
    } catch (error) {
      setDeleteRuleError(messageOf(error, 'No se pudo eliminar la recurrencia.'));
    }
  };

  return (
    <Stack spacing={2}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
        <Button
          variant="text"
          startIcon={<MaterialSymbol name="arrow_back" size={18} />}
          onClick={() => navigate('/staff/schedule')}
          sx={{ minHeight: 44 }}
        >
          Volver a la agenda
        </Button>
        <Typography variant="h4" component="h1">
          Recurrencias
        </Typography>
      </Box>

      <Card aria-label="Recurrencias activas" sx={{ borderColor: 'divider' }}>
        <CardContent
          sx={{
            p: { xs: 1.5, sm: 2 },
            '&:last-child': { pb: { xs: 1.5, sm: 2 } },
          }}
        >
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1.5 }}>
            <MaterialSymbol name="autorenew" size={20} />
            <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700 }}>
              Recurrencias activas
            </Typography>
          </Stack>
          {rulesQuery.isLoading ? (
            <LinearProgress aria-label="Cargando recurrencias" />
          ) : rulesQuery.isError ? (
            <Alert severity="error">No se pudieron cargar las recurrencias.</Alert>
          ) : (rulesQuery.data ?? []).length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              No hay recurrencias activas.
            </Typography>
          ) : (
            <Stack component="ul" spacing={1} sx={{ listStyle: 'none', m: 0, p: 0 }}>
              {(rulesQuery.data ?? []).map((rule) => {
                const activityName =
                  activities.get(rule.activityId)?.name ?? 'Actividad sin nombre';

                return (
                  <Box
                    component="li"
                    key={rule.id}
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1,
                      flexWrap: 'wrap',
                      py: 1,
                      borderTop: '1px solid',
                      borderColor: 'divider',
                      '&:first-of-type': { borderTop: 0, pt: 0 },
                    }}
                  >
                    <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                      <Typography variant="subtitle2" noWrap sx={{ fontWeight: 700 }}>
                        {activityName}
                      </Typography>
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ display: 'block' }}
                      >
                        {weekdaysLabel(rule.weekdays)} · {rule.startTime} h · desde{' '}
                        {formatDayShort(rule.startsOn)}
                      </Typography>
                    </Box>
                    <Button
                      size="small"
                      variant="outlined"
                      color="error"
                      onClick={() => {
                        setRuleError(null);
                        setRuleTarget(rule);
                      }}
                      startIcon={<MaterialSymbol name="stop_circle" size={16} />}
                      sx={{ minHeight: 44, flexShrink: 0 }}
                    >
                      Detener
                    </Button>
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() => {
                        setRuleEditError(null);
                        setRuleEditTarget(rule);
                      }}
                      startIcon={<MaterialSymbol name="edit" size={16} />}
                      sx={{ minHeight: 44, flexShrink: 0 }}
                    >
                      Editar
                    </Button>
                    <Button
                      size="small"
                      variant="contained"
                      color="error"
                      onClick={() => {
                        setDeleteRuleError(null);
                        setDeleteRuleTarget(rule);
                      }}
                      startIcon={<MaterialSymbol name="delete" size={16} />}
                      sx={{ minHeight: 44, flexShrink: 0 }}
                    >
                      Eliminar
                    </Button>
                  </Box>
                );
              })}
            </Stack>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={ruleTarget !== null}
        title="¿Detener recurrencia?"
        description={
          ruleTarget
            ? `La recurrencia de ${
                activities.get(ruleTarget.activityId)?.name ?? 'esta actividad'
              } dejará de generar clases nuevas. Las clases ya generadas se mantienen.`
            : ''
        }
        confirmLabel="Detener"
        isSubmitting={deactivateRuleMutation.isPending}
        error={ruleError}
        onConfirm={() => void submitDeactivateRule()}
        onClose={closeDeactivateRule}
      />

      <ConfirmDialog
        open={deleteRuleTarget !== null}
        title="¿Eliminar recurrencia?"
        description={
          deleteRuleTarget
            ? `Se cancelarán las clases futuras de la recurrencia de ${
                activities.get(deleteRuleTarget.activityId)?.name ?? 'esta actividad'
              } y dejará de generarse. Las clases pasadas se mantienen.`
            : ''
        }
        confirmLabel="Eliminar"
        isSubmitting={deleteRuleMutation.isPending}
        error={deleteRuleError}
        onConfirm={() => void submitDeleteRule()}
        onClose={closeDeleteRule}
      />

      <RuleEditDialog
        key={ruleEditTarget?.id ?? 'no-rule'}
        open={ruleEditTarget !== null}
        rule={ruleEditTarget}
        activityName={
          ruleEditTarget ? (activities.get(ruleEditTarget.activityId)?.name ?? 'Actividad') : ''
        }
        coaches={(coachesQuery.data ?? []).map((coach) => ({
          id: coach.id,
          label: coach.name || coach.email,
        }))}
        isSubmitting={updateRuleMutation.isPending}
        error={ruleEditError}
        onClose={closeRuleEdit}
        onSubmit={(input) => void submitRuleEdit(input)}
      />

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Stack>
  );
}
