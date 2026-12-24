import { useState } from 'react';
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
import type { CancelledSessionItem, RestoreSessionResult } from '../../sessions/api';
import { useCancelledSessions, useRestoreSession } from '../../sessions/hooks';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { messageOf } from '../components/SchedulePresentation';

const WHEN_FORMAT = new Intl.DateTimeFormat('es', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
});

/** Spanish reasons for the codes a restore can report per member. */
const FAILURE_LABELS: Record<string, string> = {
  NO_ACTIVE_PASS: 'sin crédito disponible',
  PASS_EXPIRED: 'sin crédito disponible',
  INSUFFICIENT_CREDITS: 'sin crédito disponible',
  CREDIT_KIND_UNAVAILABLE: 'sin crédito disponible',
  SESSION_FULL: 'sin cupo',
};

/** One line per reason, e.g. "2 sin cupo, 1 sin crédito disponible". */
function describeFailures(result: RestoreSessionResult): string {
  const counts = new Map<string, number>();
  for (const failure of result.failed) {
    const label = FAILURE_LABELS[failure.code] ?? 'no se pudo restaurar';
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts].map(([label, count]) => `${count} ${label}`).join(', ');
}

/**
 * Upcoming classes cancelled by a mistake or a holiday closure. An admin can
 * reopen each one; members are charged again where they can pay. Admin only;
 * reached from the Agenda.
 */
export function CancelledSessionsPage() {
  const navigate = useNavigate();
  const cancelledQuery = useCancelledSessions({ enabled: true });
  const restoreMutation = useRestoreSession();

  const [target, setTarget] = useState<CancelledSessionItem | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<{
    severity: 'success' | 'warning';
    message: string;
  } | null>(null);

  const close = () => {
    setTarget(null);
    setDialogError(null);
  };

  /** Restoring is not undoable from here: the cascade's notices are already sent. */
  const submitRestore = async () => {
    if (!target) return;

    setDialogError(null);
    try {
      const result = await restoreMutation.mutateAsync(target.id);
      close();
      const failedCount = result.failed.length;
      if (failedCount === 0) {
        setLastResult({
          severity: 'success',
          message: `Clase restaurada: ${result.restored} ${
            result.restored === 1 ? 'socio volvió' : 'socios volvieron'
          } a anotarse.`,
        });
      } else {
        setLastResult({
          severity: 'warning',
          message: `Clase reabierta con ${result.restored} ${
            result.restored === 1 ? 'socio' : 'socios'
          } anotados. Quedaron ${failedCount} sin anotar: ${describeFailures(result)}.`,
        });
      }
    } catch (error) {
      setDialogError(messageOf(error, 'No se pudo restaurar la clase.'));
    }
  };

  const items = cancelledQuery.data ?? [];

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
          Clases canceladas
        </Typography>
      </Box>

      <Typography variant="body2" color="text.secondary">
        Próximas clases que están canceladas. Si restaurás una, se reabre y se intenta volver a
        anotar a cada socio, descontando sus créditos. Quien no tenga crédito o cupo queda sin
        anotar. No se envían avisos a los socios.
      </Typography>

      {lastResult ? (
        <Alert severity={lastResult.severity} onClose={() => setLastResult(null)}>
          {lastResult.message}
        </Alert>
      ) : null}

      <Card aria-label="Clases canceladas próximas" sx={{ borderColor: 'divider' }}>
        <CardContent
          sx={{
            p: { xs: 1.5, sm: 2 },
            '&:last-child': { pb: { xs: 1.5, sm: 2 } },
          }}
        >
          {cancelledQuery.isLoading ? (
            <LinearProgress aria-label="Cargando clases canceladas" />
          ) : cancelledQuery.isError ? (
            <Alert severity="error">No se pudieron cargar las clases canceladas.</Alert>
          ) : items.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              No hay clases canceladas a futuro.
            </Typography>
          ) : (
            <Stack component="ul" spacing={1} sx={{ listStyle: 'none', m: 0, p: 0 }}>
              {items.map((item) => (
                <Box
                  component="li"
                  key={item.id}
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
                      {item.activityName || 'Actividad sin nombre'}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                      {WHEN_FORMAT.format(new Date(item.startAt))}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                      {item.restorableBookings === 0
                        ? 'Sin reservas canceladas'
                        : `${item.restorableBookings} ${
                            item.restorableBookings === 1
                              ? 'reserva cancelada'
                              : 'reservas canceladas'
                          }`}
                    </Typography>
                  </Box>
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={() => {
                      setDialogError(null);
                      setTarget(item);
                    }}
                    startIcon={<MaterialSymbol name="restore" size={16} />}
                    sx={{ minHeight: 44, flexShrink: 0 }}
                  >
                    Restaurar
                  </Button>
                </Box>
              ))}
            </Stack>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={target !== null}
        title="¿Restaurar esta clase?"
        description={
          target
            ? `Se reabre ${target.activityName || 'la clase'}.${
                target.restorableBookings > 0
                  ? ` Se intenta volver a anotar a ${target.restorableBookings} ${
                      target.restorableBookings === 1 ? 'socio' : 'socios'
                    }, descontando sus créditos. Quien no pueda pagar o no tenga cupo queda sin anotar.`
                  : ''
              } No se envían avisos.`
            : ''
        }
        confirmLabel="Restaurar"
        isSubmitting={restoreMutation.isPending}
        error={dialogError}
        onConfirm={() => void submitRestore()}
        onClose={close}
      />
    </Stack>
  );
}
