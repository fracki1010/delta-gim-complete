import type { ErrorRequestHandler } from 'express';

import { AppError } from '../errors/app-error.js';
import { logger } from '../lib/logger.js';

/**
 * Single error middleware. Maps `AppError` to its status/code envelope and keeps
 * any unexpected error opaque so internals never leak to the client.
 */
export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  // Delegate to Express' default handler once the response has started.
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof AppError) {
    res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        ...(error.details !== undefined ? { details: error.details } : {}),
      },
    });
    return;
  }

  logger.error({ err: error }, 'Unhandled error');
  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
  });
};
