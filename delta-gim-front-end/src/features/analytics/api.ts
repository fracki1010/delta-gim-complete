import { apiFetch } from '../../lib/api-client';
import type { AnalyticsOverview } from './types';

/** Read the tenant-wide metrics overview for one window. */
export async function getAnalyticsOverview(from: string, to: string): Promise<AnalyticsOverview> {
  const params = new URLSearchParams({ from, to });
  return apiFetch<AnalyticsOverview>(`/analytics/overview?${params.toString()}`);
}
