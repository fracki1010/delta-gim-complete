import { apiFetch } from '../../lib/api-client';
import type { Activity } from './types';

/** The backend wraps the catalog in `{ activities }`. */
interface ActivitiesEnvelope {
  activities: Activity[];
}

export async function getActivities(): Promise<Activity[]> {
  const { activities } = await apiFetch<ActivitiesEnvelope>('/activities');
  return activities;
}
