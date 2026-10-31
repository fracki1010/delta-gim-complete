import { apiFetch } from '../../lib/api-client';
import type { Activity, ActivityInput, ActivitySchedule } from './types';

/** The backend wraps the catalog in `{ activities }`. */
interface ActivitiesEnvelope {
  activities: Activity[];
}

interface ActivityEnvelope {
  activity: Activity;
}

export interface ListActivitiesOptions {
  readonly includeInactive?: boolean;
}

export async function getActivities(options: ListActivitiesOptions = {}): Promise<Activity[]> {
  const query = options.includeInactive ? '?includeInactive=true' : '';
  const { activities } = await apiFetch<ActivitiesEnvelope>(`/activities${query}`);
  return activities;
}

export async function createActivity(input: ActivityInput): Promise<Activity> {
  const { activity } = await apiFetch<ActivityEnvelope>('/activities', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return activity;
}

export async function updateActivity(id: string, input: Partial<ActivityInput>): Promise<Activity> {
  const { activity } = await apiFetch<ActivityEnvelope>(`/activities/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return activity;
}

/** The backend deactivates rather than deletes, preserving existing sessions. */
export async function deactivateActivity(id: string): Promise<void> {
  await apiFetch<void>(`/activities/${id}`, { method: 'DELETE' });
}

/**
 * Upcoming schedule for one activity. `days` bounds the horizon and defaults to
 * the backend's 28-day window.
 */
export async function getActivitySchedule(id: string, days?: number): Promise<ActivitySchedule> {
  const query = typeof days === 'number' ? `?days=${days}` : '';
  return apiFetch<ActivitySchedule>(`/activities/${id}/schedule${query}`);
}
