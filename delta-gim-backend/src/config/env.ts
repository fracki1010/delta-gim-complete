import 'dotenv/config';

import { z } from 'zod';

import { logger } from '../lib/logger.js';

/**
 * Environment contract. Every key is required: a missing or mistyped value must
 * stop the process before the server listens.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']),
  PORT: z.coerce.number().int().positive(),
  MONGODB_URI: z.string().min(1),
  CORS_ORIGIN: z.string().min(1),
});

export type Env = z.infer<typeof envSchema>;

/** Raised when required environment variables are missing or invalid. */
export class EnvValidationError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(
      `Invalid environment configuration:\n${issues.map((issue) => `  - ${issue}`).join('\n')}`,
    );
    this.name = 'EnvValidationError';
    this.issues = issues;
  }
}

function describeIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const key = issue.path.length > 0 ? issue.path.join('.') : '(root)';
    return `${key}: ${issue.message}`;
  });
}

/**
 * Parse and validate an environment source into a typed config.
 * Throws `EnvValidationError` naming every offending key; no side effects.
 */
export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new EnvValidationError(describeIssues(result.error));
  }
  return result.data;
}

/**
 * Fail-fast loader used at boot. On invalid config it logs the offending keys
 * and exits non-zero before the server listens.
 */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  try {
    return parseEnv(source);
  } catch (error) {
    if (error instanceof EnvValidationError) {
      logger.error({ issues: error.issues }, 'Environment validation failed');
    } else {
      logger.error({ err: error }, 'Failed to load environment');
    }
    process.exit(1);
    throw error; // Unreachable when process.exit runs; keeps the return type honest.
  }
}

/** Validated, typed config. Importing this module validates the environment. */
export const env: Env = loadEnv();
