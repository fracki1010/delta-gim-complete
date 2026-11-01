import type { RequestHandler } from 'express';

import { connectionState, isDatabaseReady } from '../../lib/db.js';

/**
 * `GET /health` — overall status plus database readiness.
 *
 * The probe fails with 503 while the database is unavailable, so an orchestrator
 * or container healthcheck never marks an unusable API as healthy.
 */
export const getHealth: RequestHandler = (_req, res) => {
  const databaseReady = isDatabaseReady();
  res.status(databaseReady ? 200 : 503).json({
    status: databaseReady ? 'ok' : 'degraded',
    database: connectionState(),
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
};

/**
 * `GET /ready` — readiness probe. Unlike `/health` it fails the request (503)
 * so the platform stops routing traffic while a dependency is unavailable.
 */
export const getReady: RequestHandler = (_req, res) => {
  const databaseReady = isDatabaseReady();
  res.status(databaseReady ? 200 : 503).json({
    status: databaseReady ? 'ready' : 'not_ready',
    database: connectionState(),
    timestamp: new Date().toISOString(),
  });
};
