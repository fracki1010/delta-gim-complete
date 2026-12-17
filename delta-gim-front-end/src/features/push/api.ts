import { apiFetch } from '../../lib/api-client';

export interface PushConfig {
  /** Null when the server has no VAPID key pair; the toggle is then hidden. */
  publicKey: string | null;
}

export function getPushConfig(): Promise<PushConfig> {
  return apiFetch<PushConfig>('/push/config');
}

/** Serialized `PushSubscription.toJSON()` shape the backend expects. */
export interface PushSubscriptionPayload {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export async function saveSubscription(subscription: PushSubscriptionPayload): Promise<void> {
  await apiFetch<void>('/push/subscriptions', {
    method: 'POST',
    body: JSON.stringify(subscription),
  });
}

export async function deleteSubscription(endpoint: string): Promise<void> {
  await apiFetch<void>('/push/subscriptions', {
    method: 'DELETE',
    body: JSON.stringify({ endpoint }),
  });
}
