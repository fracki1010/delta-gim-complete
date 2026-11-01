import { resolveBaseUrl } from '../../lib/api-client';
import type { HealthResponse } from './types';

/**
 * The probe is mounted at the backend root, outside the API prefix. Derive the
 * origin from the configured API base so a Firebase build pointed at
 * `https://host/api` still asks `https://host/health`.
 */
function healthUrl(): string {
  const base = resolveBaseUrl().replace(/\/api\/?$/, '');
  return `${base}/health`;
}

/**
 * Read the backend's own health document. A degraded API answers 503 with the
 * same body shape, so that response is displayed instead of treated as a
 * transport error.
 */
export async function getHealth(): Promise<HealthResponse> {
  const response = await fetch(healthUrl(), { headers: { Accept: 'application/json' } });

  if (!response.ok && response.status !== 503) {
    throw new Error(`La comprobación de estado falló (${response.status})`);
  }

  return (await response.json()) as HealthResponse;
}
