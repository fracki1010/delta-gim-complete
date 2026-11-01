import { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Checkbox from '@mui/material/Checkbox';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormGroup from '@mui/material/FormGroup';
import FormHelperText from '@mui/material/FormHelperText';
import FormLabel from '@mui/material/FormLabel';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { HEALTH_CONDITION_LABELS } from '../../users/health';
import {
  HEALTH_CONDITIONS,
  type EmergencyContact,
  type HealthCondition,
  type HealthRecord,
  type SaveHealthRecordInput,
} from '../../users/types';
import { FormDialog } from './FormDialog';

const EMPTY_CONTACT: EmergencyContact = { name: '', relationship: '', phone: '' };

export interface HealthRecordFormDialogProps {
  readonly open: boolean;
  /** Current stored record, or `null` when the member has none yet. */
  readonly record: HealthRecord | null;
  readonly isSubmitting: boolean;
  /** API or validation failure shown inside the sheet without closing it. */
  readonly error: string | null;
  readonly onClose: () => void;
  readonly onSubmit: (input: SaveHealthRecordInput) => void;
}

function isContactComplete(contact: EmergencyContact): boolean {
  return (
    contact.name.trim().length > 0 &&
    contact.relationship.trim().length > 0 &&
    contact.phone.trim().length > 0
  );
}

function isContactBlank(contact: EmergencyContact): boolean {
  return (
    contact.name.trim().length === 0 &&
    contact.relationship.trim().length === 0 &&
    contact.phone.trim().length === 0
  );
}

function trimContact(contact: EmergencyContact): EmergencyContact {
  return {
    name: contact.name.trim(),
    relationship: contact.relationship.trim(),
    phone: contact.phone.trim(),
  };
}

/** Keep only non-empty optional text so the record never stores blank strings. */
function optionalText(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

interface ContactFieldsProps {
  readonly legend: string;
  readonly required?: boolean;
  readonly value: EmergencyContact;
  readonly onChange: (field: keyof EmergencyContact, value: string) => void;
}

function ContactFields({ legend, required = false, value, onChange }: ContactFieldsProps) {
  return (
    <Stack spacing={1}>
      <Typography variant="subtitle2" component="p">
        {legend}
        {required ? ' *' : ''}
      </Typography>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' },
          gap: 1,
        }}
      >
        <TextField
          label="Nombre"
          value={value.name}
          onChange={(event) => onChange('name', event.target.value)}
          required={required}
          fullWidth
        />
        <TextField
          label="Vínculo"
          value={value.relationship}
          onChange={(event) => onChange('relationship', event.target.value)}
          required={required}
          fullWidth
        />
        <TextField
          label="Teléfono"
          value={value.phone}
          onChange={(event) => onChange('phone', event.target.value)}
          required={required}
          fullWidth
        />
      </Box>
    </Stack>
  );
}

/**
 * Bottom-sheet form for the structured medical record. The first emergency
 * contact is required, the second is optional but must be complete if started.
 */
export function HealthRecordFormDialog({
  open,
  record,
  isSubmitting,
  error,
  onClose,
  onSubmit,
}: HealthRecordFormDialogProps) {
  const [bloodType, setBloodType] = useState('');
  const [insurance, setInsurance] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [conditions, setConditions] = useState<HealthCondition[]>([]);
  const [otherCondition, setOtherCondition] = useState('');
  const [allergies, setAllergies] = useState('');
  const [medications, setMedications] = useState('');
  const [restrictions, setRestrictions] = useState('');
  const [notes, setNotes] = useState('');
  const [emergencyContact, setEmergencyContact] = useState<EmergencyContact>(EMPTY_CONTACT);
  const [emergencyContact2, setEmergencyContact2] = useState<EmergencyContact>(EMPTY_CONTACT);

  // Re-seed the form from the stored record every time the sheet opens.
  useEffect(() => {
    if (!open) return;
    setBloodType(record?.bloodType ?? '');
    setInsurance(record?.insurance ?? '');
    setDoctorName(record?.doctorName ?? '');
    setConditions(record?.conditions ?? []);
    setOtherCondition(record?.otherCondition ?? '');
    setAllergies(record?.allergies ?? '');
    setMedications(record?.medications ?? '');
    setRestrictions(record?.restrictions ?? '');
    setNotes(record?.notes ?? '');
    setEmergencyContact(record?.emergencyContact ?? EMPTY_CONTACT);
    setEmergencyContact2(record?.emergencyContact2 ?? EMPTY_CONTACT);
  }, [open, record]);

  const otherSelected = conditions.includes('other');
  const otherConditionValid = !otherSelected || otherCondition.trim().length > 0;
  const secondContactStarted = !isContactBlank(emergencyContact2);
  const secondContactValid = !secondContactStarted || isContactComplete(emergencyContact2);
  const canSubmit =
    isContactComplete(emergencyContact) && otherConditionValid && secondContactValid;

  const toggleCondition = (condition: HealthCondition, checked: boolean) => {
    setConditions((current) =>
      checked ? [...current, condition] : current.filter((entry) => entry !== condition),
    );
  };

  const updateContact = (
    setter: (contact: EmergencyContact) => void,
    current: EmergencyContact,
    field: keyof EmergencyContact,
    value: string,
  ) => {
    setter({ ...current, [field]: value });
  };

  const handleSubmit = () => {
    if (!canSubmit) return;

    const input: SaveHealthRecordInput = {
      conditions,
      emergencyContact: trimContact(emergencyContact),
      ...(optionalText(bloodType) ? { bloodType: optionalText(bloodType) } : {}),
      ...(optionalText(insurance) ? { insurance: optionalText(insurance) } : {}),
      ...(optionalText(doctorName) ? { doctorName: optionalText(doctorName) } : {}),
      ...(otherSelected && optionalText(otherCondition)
        ? { otherCondition: optionalText(otherCondition) }
        : {}),
      ...(optionalText(allergies) ? { allergies: optionalText(allergies) } : {}),
      ...(optionalText(medications) ? { medications: optionalText(medications) } : {}),
      ...(optionalText(restrictions) ? { restrictions: optionalText(restrictions) } : {}),
      ...(optionalText(notes) ? { notes: optionalText(notes) } : {}),
      ...(secondContactStarted ? { emergencyContact2: trimContact(emergencyContact2) } : {}),
    };

    onSubmit(input);
  };

  return (
    <FormDialog
      open={open}
      title="Ficha médica"
      submitLabel="Guardar"
      isSubmitting={isSubmitting}
      submitDisabled={!canSubmit}
      error={error}
      onClose={onClose}
      onSubmit={handleSubmit}
    >
      <Stack spacing={2} sx={{ pt: 1 }}>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' },
            gap: 1,
          }}
        >
          <TextField
            label="Grupo sanguíneo"
            value={bloodType}
            onChange={(event) => setBloodType(event.target.value)}
            slotProps={{ htmlInput: { maxLength: 5 } }}
            fullWidth
          />
          <TextField
            label="Obra social"
            value={insurance}
            onChange={(event) => setInsurance(event.target.value)}
            fullWidth
          />
          <TextField
            label="Médico de cabecera"
            value={doctorName}
            onChange={(event) => setDoctorName(event.target.value)}
            slotProps={{ htmlInput: { maxLength: 40 } }}
            fullWidth
          />
        </Box>

        <FormControl component="fieldset" fullWidth>
          <FormLabel component="legend">Condiciones</FormLabel>
          <FormGroup row sx={{ flexWrap: 'wrap' }}>
            {HEALTH_CONDITIONS.map((condition) => (
              <FormControlLabel
                key={condition}
                control={
                  <Checkbox
                    checked={conditions.includes(condition)}
                    onChange={(event) => toggleCondition(condition, event.target.checked)}
                  />
                }
                label={HEALTH_CONDITION_LABELS[condition]}
                sx={{ minHeight: 44, mr: 1.5 }}
              />
            ))}
          </FormGroup>
          <FormHelperText>Marcá todo lo que corresponda.</FormHelperText>
        </FormControl>

        {otherSelected ? (
          <TextField
            label="Detalle de otras condiciones"
            value={otherCondition}
            onChange={(event) => setOtherCondition(event.target.value)}
            error={!otherConditionValid}
            helperText={otherConditionValid ? undefined : 'Describí la otra condición.'}
            multiline
            minRows={2}
            fullWidth
            required
          />
        ) : null}

        <TextField
          label="Alergias"
          value={allergies}
          onChange={(event) => setAllergies(event.target.value)}
          multiline
          minRows={2}
          fullWidth
        />
        <TextField
          label="Medicamentos"
          value={medications}
          onChange={(event) => setMedications(event.target.value)}
          multiline
          minRows={2}
          fullWidth
        />
        <TextField
          label="Restricciones"
          value={restrictions}
          onChange={(event) => setRestrictions(event.target.value)}
          multiline
          minRows={2}
          fullWidth
        />
        <TextField
          label="Observaciones"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          multiline
          minRows={2}
          fullWidth
        />

        <ContactFields
          legend="Contacto de emergencia"
          required
          value={emergencyContact}
          onChange={(field, value) =>
            updateContact(setEmergencyContact, emergencyContact, field, value)
          }
        />

        <ContactFields
          legend="Segundo contacto (opcional)"
          value={emergencyContact2}
          onChange={(field, value) =>
            updateContact(setEmergencyContact2, emergencyContact2, field, value)
          }
        />
        {!secondContactValid ? (
          <Typography variant="caption" color="error">
            Completá nombre, vínculo y teléfono del segundo contacto o dejalo vacío.
          </Typography>
        ) : null}
      </Stack>
    </FormDialog>
  );
}
