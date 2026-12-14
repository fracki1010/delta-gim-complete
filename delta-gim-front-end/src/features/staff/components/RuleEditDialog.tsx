import { useState } from 'react';
import { Alert, Box, MenuItem, Stack, TextField, Typography } from '@mui/material';

import type { SessionRuleUpdateInput } from '../../sessions/api';
import type { SessionRule } from '../../sessions/types';
import { FormDialog } from './FormDialog';

export interface RuleCoachOption {
  readonly id: string;
  readonly label: string;
}

export interface RuleEditDialogProps {
  readonly open: boolean;
  /** The template being edited. The parent keys this component by rule id. */
  readonly rule: SessionRule | null;
  readonly activityName: string;
  readonly coaches: readonly RuleCoachOption[];
  readonly isSubmitting?: boolean;
  readonly error?: string | null;
  readonly onClose: () => void;
  readonly onSubmit: (input: SessionRuleUpdateInput) => void;
}

interface RuleDraft {
  readonly startTime: string;
  readonly coachId: string;
  readonly capacity: string;
}

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function draftFrom(rule: SessionRule | null): RuleDraft {
  return {
    startTime: rule?.startTime ?? '',
    coachId: rule?.coachId ?? '',
    capacity: rule ? String(rule.capacity) : '',
  };
}

/** Edits a recurrence template. Only the fields that changed are sent. */
export function RuleEditDialog({
  open,
  rule,
  activityName,
  coaches,
  isSubmitting = false,
  error,
  onClose,
  onSubmit,
}: RuleEditDialogProps) {
  const [draft, setDraft] = useState<RuleDraft>(() => draftFrom(rule));
  const [errors, setErrors] = useState<Partial<Record<keyof RuleDraft, string>>>({});

  const timeChanged = rule !== null && draft.startTime !== rule.startTime;
  const coachChanged = rule !== null && (draft.coachId || null) !== (rule.coachId ?? null);

  const submit = () => {
    if (!rule) return;
    const next: Partial<Record<keyof RuleDraft, string>> = {};
    if (!TIME_PATTERN.test(draft.startTime)) next.startTime = 'Usa el formato HH:mm';
    const capacity = Number(draft.capacity);
    if (!Number.isInteger(capacity) || capacity < 1) next.capacity = 'Debe ser un entero de 1 o más';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    const patch: SessionRuleUpdateInput = {};
    if (timeChanged) patch.startTime = draft.startTime;
    if (coachChanged) patch.coachId = draft.coachId || null;
    if (capacity !== rule.capacity) patch.capacity = capacity;

    if (Object.keys(patch).length === 0) {
      onClose();
      return;
    }
    onSubmit(patch);
  };

  return (
    <FormDialog
      open={open}
      title={`Editar recurrencia — ${activityName}`}
      submitLabel={timeChanged ? 'Cambiar hora' : 'Guardar cambios'}
      isSubmitting={isSubmitting}
      error={error}
      onClose={onClose}
      onSubmit={submit}
    >
      <Stack spacing={2} sx={{ pt: 1 }}>
        {timeChanged ? (
          <Alert severity="warning">
            Cambiar la hora cancela las clases futuras de esta recurrencia que tengan socios
            inscritos. A cada socio se le devuelve el crédito o pase y se le avisa. Después se
            generan las clases en la hora nueva.
          </Alert>
        ) : null}
        <TextField
          label="Hora de inicio"
          type="time"
          value={draft.startTime}
          onChange={(event) => setDraft((current) => ({ ...current, startTime: event.target.value }))}
          error={Boolean(errors.startTime)}
          helperText={errors.startTime}
          slotProps={{ inputLabel: { shrink: true } }}
          fullWidth
        />
        <TextField
          select
          label="Coach"
          value={draft.coachId}
          onChange={(event) => setDraft((current) => ({ ...current, coachId: event.target.value }))}
          helperText={coachChanged ? 'Se avisa a los socios inscritos en las clases afectadas' : undefined}
          fullWidth
        >
          <MenuItem value="">Sin asignar</MenuItem>
          {coaches.map((coach) => (
            <MenuItem key={coach.id} value={coach.id}>
              {coach.label}
            </MenuItem>
          ))}
        </TextField>
        <Box>
          <TextField
            label="Capacidad"
            type="number"
            value={draft.capacity}
            onChange={(event) =>
              setDraft((current) => ({ ...current, capacity: event.target.value }))
            }
            error={Boolean(errors.capacity)}
            helperText={errors.capacity ?? 'No puede bajar de los inscritos de una clase futura'}
            fullWidth
          />
        </Box>
        <Typography variant="caption" color="text.secondary">
          Los cambios aplican a esta clase y a las siguientes de la recurrencia.
        </Typography>
      </Stack>
    </FormDialog>
  );
}
