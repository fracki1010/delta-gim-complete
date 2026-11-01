import type { HealthCondition, MedicalStatus } from './types';

/** Spanish label for every condition the backend accepts. */
export const HEALTH_CONDITION_LABELS: Record<HealthCondition, string> = {
  cardiac: 'Cardíaca',
  bloodPressure: 'Presión arterial',
  diabetes: 'Diabetes',
  asthma: 'Asma',
  epilepsy: 'Epilepsia',
  recentInjury: 'Lesión reciente',
  backKnee: 'Espalda o rodilla',
  pregnancy: 'Embarazo',
  other: 'Otras',
};

/** Spanish label for the derived medical-certificate state. */
export const MEDICAL_STATUS_LABELS: Record<MedicalStatus, string> = {
  none: 'Sin apto',
  valid: 'Vigente',
  expired: 'Vencido',
};

/**
 * Human label for a condition. `other` carries the free-text detail, so it is
 * shown as written instead of the generic "Otras".
 */
export function healthConditionLabel(
  condition: HealthCondition,
  otherCondition?: string | null,
): string {
  if (condition === 'other') {
    const detail = otherCondition?.trim();
    return detail ? detail : HEALTH_CONDITION_LABELS.other;
  }
  return HEALTH_CONDITION_LABELS[condition];
}
