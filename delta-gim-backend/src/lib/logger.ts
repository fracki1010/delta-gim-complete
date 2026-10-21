import { pino } from 'pino';

/**
 * Application logger.
 *
 * Redacts secrets so the Mongo URI, JWT/CSRF keys, cookies, and bearer tokens
 * never reach the logs, even when they are attached to request/connection
 * metadata.
 */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  redact: {
    paths: [
      'MONGODB_URI',
      'mongodbUri',
      '*.MONGODB_URI',
      'GOOGLE_CLIENT_ID',
      'JWT_ACCESS_SECRET',
      'JWT_REFRESH_SECRET',
      'CSRF_SECRET',
      'accessSecret',
      'refreshSecret',
      'csrfSecret',
      '*.GOOGLE_CLIENT_ID',
      '*.JWT_ACCESS_SECRET',
      '*.JWT_REFRESH_SECRET',
      '*.CSRF_SECRET',
      '*.accessSecret',
      '*.refreshSecret',
      '*.csrfSecret',
      'authorization',
      'Authorization',
      'req.headers.authorization',
      'headers.authorization',
      'headers.Authorization',
      '*.authorization',
      'cookie',
      'Cookie',
      'req.headers.cookie',
      'headers.cookie',
      'headers.Cookie',
      '*.cookie',
      'set-cookie',
      'req.headers["set-cookie"]',
      'headers["set-cookie"]',
      'res.headers["set-cookie"]',
    ],
    censor: '[REDACTED]',
  },
});

export type Logger = typeof logger;
