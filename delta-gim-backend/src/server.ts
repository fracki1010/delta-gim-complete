import type { Server } from 'node:http';

import { buildApp } from './app.js';
import { env } from './config/env.js';
import { connect, disconnect } from './lib/db.js';
import { logger } from './lib/logger.js';

async function start(): Promise<void> {
  // Connect before serving so the API never answers without its dependency.
  await connect(env.MONGODB_URI);

  const app = buildApp();
  const server: Server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'Server listening');
  });

  let shuttingDown = false;
  const shutdown = (signal: NodeJS.Signals): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down');

    server.close(async () => {
      try {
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
