import { apiFetch } from '../../lib/api-client';
import type { HealthResponse } from './types';

export function getHealth(): Promise<HealthResponse> {
  return apiFetch<HealthResponse>('/health');
}
