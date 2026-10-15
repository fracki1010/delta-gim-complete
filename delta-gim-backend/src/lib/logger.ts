import { pino } from 'pino';

/**
 * Application logger.
 *
 * Redacts secrets so the Mongo URI and bearer tokens never reach the logs,
 * even when they are attached to request/connection metadata.
 */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  redact: {
    paths: [
      'MONGODB_URI',
      'mongodbUri',
      '*.MONGODB_URI',
      'authorization',
      'Authorization',
      'req.headers.authorization',
      'headers.authorization',
      'headers.Authorization',
      '*.authorization',
    ],
    censor: '[REDACTED]',
  },
});

export type Logger = typeof logger;
