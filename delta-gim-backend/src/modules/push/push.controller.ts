import type { RequestHandler } from 'express';
import { Types } from 'mongoose';

import { AppError } from '../../errors/app-error.js';
import { PushSubscriptionModel } from '../../models/push-subscription.js';
import type { PushSender } from './push.service.js';
import type { PushSubscriptionBody } from './push.schemas.js';

export interface PushController {
  config: RequestHandler;
  subscribe: RequestHandler;
  unsubscribe: RequestHandler;
}

function tenantOf(req: Parameters<RequestHandler>[0]): string {
  const tenantId = req.context?.tenantId;
  if (!tenantId) throw new AppError(403, 'TENANT_REQUIRED', 'Se requiere el contexto del gimnasio');
  return tenantId;
}

function actorOf(req: Parameters<RequestHandler>[0]): string {
  const actorId = req.context?.actorId;
  if (!actorId) throw new AppError(401, 'AUTH_REQUIRED', 'Se requiere autenticación');
  return actorId;
}

/** Self-scoped device registration: the tenant and member come from the token. */
export function createPushController(sender: PushSender): PushController {
  return {
    config: (_req, res) => {
      res.status(200).json({ publicKey: sender.publicKey });
    },

    subscribe: async (req, res) => {
      if (!sender.publicKey) {
        throw new AppError(503, 'PUSH_DISABLED', 'Las notificaciones push no están configuradas');
      }
      const body = req.validated.body as PushSubscriptionBody;
      // A device that changes owner re-registers its endpoint under the new member.
      await PushSubscriptionModel.updateOne(
        { endpoint: body.endpoint },
        {
          $set: {
            tenantId: new Types.ObjectId(tenantOf(req)),
            userId: new Types.ObjectId(actorOf(req)),
            keys: body.keys,
          },
        },
        { upsert: true },
      );
      res.status(204).end();
    },

    unsubscribe: async (req, res) => {
      const { endpoint } = req.validated.body as { endpoint: string };
      await PushSubscriptionModel.deleteOne({
        endpoint,
        tenantId: new Types.ObjectId(tenantOf(req)),
        userId: new Types.ObjectId(actorOf(req)),
      });
      res.status(204).end();
    },
  };
}
