import type { RequestHandler } from 'express';

import { connectionState, isDatabaseReady } from '../../lib/db.js';

/**
 * `GET /health` — overall status plus database readiness.
 */
export const getHealth: RequestHandler = (_req, res) => {
  const databaseReady = isDatabaseReady();
  res.status(200).json({
    status: databaseReady ? 'ok' : 'degraded',
    database: connectionState(),
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
};
