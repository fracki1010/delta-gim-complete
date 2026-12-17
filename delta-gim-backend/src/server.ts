import type { Server } from 'node:http';

import { buildApp } from './app.js';
import { env } from './config/env.js';
import { connect, disconnect } from './lib/db.js';
import { logger } from './lib/logger.js';
import { createNotificationPort } from './modules/notifications/notifications.port.js';
import { createNotificationService } from './modules/notifications/notifications.service.js';
import { createClassReminderWorker } from './modules/push/class-reminders.js';
import { ensureInfiniteRules } from './modules/sessions/session-rules.js';
import { createInfiniteMaterializationWorker } from './modules/sessions/session-materialization.worker.js';

async function start(): Promise<void> {
  // Connect before serving so the API never answers without its dependency.
  await connect(env.MONGODB_URI);

  const app = buildApp();
  // Bind every interface so the platform router can reach the container.
  const server: Server = app.listen(env.PORT, '0.0.0.0', () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'Server listening');
  });

  // Rolling materialization is no longer read-triggered only: one pass shortly
  // after boot and then daily keeps every tenant's infinite rules ahead. The
  // same notifier the API uses warns the members of regenerated occurrences.
  const notificationPort = createNotificationPort(createNotificationService());
  const materializationWorker = createInfiniteMaterializationWorker({
    materializeTenant: (tenantId, through) =>
      ensureInfiniteRules(tenantId, through, { notificationPort }),
  });
  materializationWorker.start();

  // Class reminders: a 60-minute lead push plus an in-app notification.
  const reminderNotifications = createNotificationService();
  const reminderWorker = createClassReminderWorker({
    notify: (inputs) => reminderNotifications.createMany(inputs),
  });
  reminderWorker.start();

  // Cloud Run allows a bounded grace period; never let a hung socket exceed it.
  const FORCED_EXIT_MS = 10_000;

  let shuttingDown = false;
  const shutdown = (signal: NodeJS.Signals): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down');

    const forceExit = setTimeout(() => {
      logger.error({ signal }, 'Forced shutdown after grace period');
      process.exit(1);
    }, FORCED_EXIT_MS);
    forceExit.unref();

    server.close(async () => {
      clearTimeout(forceExit);
      try {
        await materializationWorker.stop();
        reminderWorker.stop();
        await disconnect();
        process.exit(0);
      } catch (error) {
        logger.error({ err: error }, 'Error during shutdown');
        process.exit(1);
      }
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((error) => {
  logger.error({ err: error }, 'Failed to start server');
  process.exit(1);
});
