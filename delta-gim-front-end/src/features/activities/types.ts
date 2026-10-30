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
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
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
  isActive?: boolean;
}
