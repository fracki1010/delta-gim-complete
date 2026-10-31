import type { RequestHandler } from 'express';

import { AppError } from '../errors/app-error.js';
import type { EventBus } from './event-bus.js';

/** Keepalive cadence; proxies and browsers drop idle streams well before this. */
const HEARTBEAT_MS = 25_000;

export interface EventController {
  stream: RequestHandler;
}

function tenantOf(req: Parameters<RequestHandler>[0]): string {
  const tenantId = req.context?.tenantId;
  if (!tenantId) {
    throw new AppError(403, 'TENANT_REQUIRED', 'Se requiere el contexto del gimnasio');
  }
  return tenantId;
}

/**
 * Server-Sent Events stream for the caller's tenant.
 *
 * The tenant comes from the verified access token, so a client can never
 * subscribe to another gym. Each published hint is written as one JSON frame;
 * a comment heartbeat keeps intermediaries from closing an idle connection.
 * The listener and the heartbeat are released as soon as the client goes away,
 * which is the only lifecycle hook an SSE connection needs.
 */
export function createEventController(bus: EventBus): EventController {
  return {
    stream: (req, res) => {
      const tenantId = tenantOf(req);

      res.status(200);
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      // Nginx buffers proxied bodies by default; this opts the stream out even
      // when the location-level directive is missing from an older deployment.
      res.setHeader('X-Accel-Buffering', 'no');

      // Subscribe before flushing so the first event published after the
      // client receives headers can never be missed.
      const unsubscribe = bus.subscribe(tenantId, (topics) => {
        res.write(`data: ${JSON.stringify({ topics })}\n\n`);
      });

      res.flushHeaders();

      const heartbeat = setInterval(() => {
        res.write(': ping\n\n');
      }, HEARTBEAT_MS);
      heartbeat.unref();

      req.once('close', () => {
        clearInterval(heartbeat);
        unsubscribe();
      });
    },
  };
}
