import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { formatCalendarDate } from '../../../lib/format';
import { healthConditionLabel } from '../../users/health';
import type { UserDetail } from '../../users/types';
import { MEDICAL_STATUS_META } from './memberStatus';
import { StatusChip } from './StatusChip';

export interface HealthRecordSummaryProps {
  readonly user: UserDetail;
}

function DetailLine({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <Typography variant="body2" component="p">
      <Box component="span" sx={{ color: 'text.secondary' }}>
        {label}:{' '}
      </Box>
      {value}
    </Typography>
  );
}

/**
 * Read-only view of a member's structured medical record. The certificate
 * state, derived alert, conditions and the people to call are always visible;
 * optional text fields only appear when they carry something.
 */
export function HealthRecordSummary({ user }: HealthRecordSummaryProps) {
  const record = user.healthRecord;
  const summary = user.healthSummary;
  const medicalMeta = MEDICAL_STATUS_META[user.medical.status];

  if (!record) {
    return (
      <Stack spacing={1}>
        <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
          <StatusChip label={`Apto: ${medicalMeta.label}`} tone={medicalMeta.tone} />
        </Stack>
        <Typography variant="body2" color="text.secondary">
          La administración todavía no cargó la ficha médica.
        </Typography>
      </Stack>
    );
  }

  return (
    <Stack spacing={1.5}>
      <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1, alignItems: 'center' }}>
        <StatusChip label={`Apto: ${medicalMeta.label}`} tone={medicalMeta.tone} />
        {summary.alert ? (
          <Chip size="small" color="warning" variant="outlined" label="Alerta médica" />
        ) : (
          <Chip size="small" color="success" variant="outlined" label="Sin alertas" />
        )}
        {record.declaredAt ? (
          <Typography variant="caption" color="text.secondary">
            Actualizada {formatCalendarDate(record.declaredAt)}
          </Typography>
        ) : null}
      </Stack>

      <Box>
        <Typography variant="caption" color="text.secondary" component="p">
          Condiciones
        </Typography>
        {record.conditions.length > 0 ? (
          <Stack direction="row" spacing={0.5} sx={{ flexWrap: 'wrap', rowGap: 0.5 }}>
            {record.conditions.map((condition) => (
              <Chip
                key={condition}
                size="small"
                variant="outlined"
                label={healthConditionLabel(condition, record.otherCondition)}
              />
            ))}
          </Stack>
        ) : (
          <Typography variant="body2" color="text.secondary">
            Sin condiciones registradas.
          </Typography>
        )}
      </Box>

      {record.allergies ? <DetailLine label="Alergias" value={record.allergies} /> : null}

      <Box>
        <Typography variant="caption" color="text.secondary" component="p">
          Contacto de emergencia
        </Typography>
        <Typography variant="body2" component="p">
          {record.emergencyContact.name} · {record.emergencyContact.relationship}
        </Typography>
        <Typography variant="body2" color="text.secondary" component="p">
          {record.emergencyContact.phone}
        </Typography>
      </Box>

      {record.restrictions ? (
        <DetailLine label="Restricciones" value={record.restrictions} />
      ) : null}
      {record.notes ? <DetailLine label="Observaciones" value={record.notes} /> : null}
    </Stack>
  );
}
