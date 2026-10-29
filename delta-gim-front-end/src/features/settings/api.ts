import { apiFetch } from '../../lib/api-client';
import type { SettingsInput, TenantSettings } from './types';

/** The backend wraps the settings in `{ settings }`. */
interface SettingsEnvelope {
  settings: TenantSettings;
}

export async function getSettings(): Promise<TenantSettings> {
  const { settings } = await apiFetch<SettingsEnvelope>('/settings');
  return settings;
}

export async function updateSettings(input: SettingsInput): Promise<TenantSettings> {
  const { settings } = await apiFetch<SettingsEnvelope>('/settings', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return settings;
}
