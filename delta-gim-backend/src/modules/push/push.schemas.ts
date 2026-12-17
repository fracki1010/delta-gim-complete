import { z } from 'zod';

/** A browser `PushSubscription.toJSON()` payload. */
export const pushSubscriptionBody = z.object({
  endpoint: z.string().trim().url('endpoint inválido').max(2048),
  keys: z.object({
    p256dh: z.string().min(1).max(256),
    auth: z.string().min(1).max(256),
  }),
});

export const pushUnsubscribeBody = z.object({
  endpoint: z.string().trim().url('endpoint inválido').max(2048),
});

export type PushSubscriptionBody = z.infer<typeof pushSubscriptionBody>;
