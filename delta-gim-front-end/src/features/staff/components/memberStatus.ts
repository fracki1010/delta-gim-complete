import type { MedicalState, MembershipState } from '../../users/types';
import type { StatusTone } from './StatusChip';

export interface StatusMeta {
  readonly label: string;
  readonly tone: StatusTone;
}

/** Spanish label and tone for each derived membership state. */
export const MEMBERSHIP_STATUS_META: Record<MembershipState['status'], StatusMeta> = {
  none: { label: 'Sin cuota', tone: 'default' },
  active: { label: 'Al día', tone: 'success' },
  expired: { label: 'Vencida', tone: 'error' },
};

/** Spanish label and tone for each derived medical-certificate state. */
export const MEDICAL_STATUS_META: Record<MedicalState['status'], StatusMeta> = {
  none: { label: 'Sin apto', tone: 'default' },
  valid: { label: 'Vigente', tone: 'success' },
  expired: { label: 'Vencido', tone: 'error' },
};
