import type { CreditKind } from '../passes/types';
import type { Session } from '../sessions/types';

/** Activity families exposed by `GET /activities`. */
export type ActivityCategory =
  'cross' | 'cycle' | 'strength' | 'cardio' | 'functional' | 'flexibility' | 'other';

/** Tenant-scoped activity template returned by the backend catalog. */
export interface Activity {
  id: string;
  tenantId: string;
  name: string;
  description?: string;
  category: ActivityCategory;
  durationMinutes: number;
  defaultCapacity: number;
  defaultCoachId: string | null;
  location?: string;
  zone?: string;
  color?: string;
  icon?: string;
  /** Credits this activity costs per seat; `null` inherits the tenant default. */
  creditCost: number | null;
  /** Credit family this activity spends; `general` for group classes. */
  creditKind: CreditKind;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Resolved default coach identity; `null` when the activity has no coach. */
export interface ActivityScheduleCoach {
  id: string;
  name: string;
}

/**
 * Activity detail plus its upcoming, pool-aware sessions, as returned by
 * `GET /activities/:id/schedule`.
 */
export interface ActivitySchedule {
  activity: Activity;
  coach: ActivityScheduleCoach | null;
  sessions: Session[];
  nextSessionAt: string | null;
}

/** Writable catalog fields accepted by the activity endpoints. */
export interface ActivityInput {
  name: string;
  category: ActivityCategory;
  durationMinutes: number;
  defaultCapacity: number;
  description?: string;
  location?: string;
  zone?: string;
  color?: string;
  icon?: string;
  /** `null` explicitly inherits the tenant default; omit to leave untouched. */
  creditCost?: number | null;
  /** Credit family this activity spends; omit to keep the stored value. */
  creditKind?: CreditKind;
  isActive?: boolean;
}
