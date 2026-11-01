import { MEDICAL_STATUS_LABELS } from '../../users/health';
import type { MedicalState } from '../../users/types';
import type { StatusTone } from './StatusChip';

export interface StatusMeta {
  readonly label: string;
  readonly tone: StatusTone;
}

/** Spanish label and tone for each derived medical-certificate state. */
export const MEDICAL_STATUS_META: Record<MedicalState['status'], StatusMeta> = {
  none: { label: MEDICAL_STATUS_LABELS.none, tone: 'default' },
  valid: { label: MEDICAL_STATUS_LABELS.valid, tone: 'success' },
  expired: { label: MEDICAL_STATUS_LABELS.expired, tone: 'error' },
};
