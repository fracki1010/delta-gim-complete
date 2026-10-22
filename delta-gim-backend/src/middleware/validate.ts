import type { RequestHandler } from 'express';
import { z } from 'zod';

import { AppError } from '../errors/app-error.js';

// Validation details are serialized to the client, so zod's built-in issue
// messages follow the product language. Custom schema messages are translated
// at their definition site.
z.config(z.locales.es());

export interface ValidationSchemas {
  body?: z.ZodType;
  query?: z.ZodType;
  params?: z.ZodType;
}

export interface ValidatedRequest {
  body?: unknown;
  query?: unknown;
  params?: unknown;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Parsed, typed request input produced by `validate`. */
      validated: ValidatedRequest;
    }
  }
}

function toAppError(scope: keyof ValidationSchemas, error: z.ZodError): AppError {
  const details = error.issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }));
  return new AppError(400, 'VALIDATION_ERROR', `Solicitud no válida: ${scope}`, details);
}

/**
 * Validate external input at the route boundary. Invalid input is rejected with
 * a 400 before the controller runs. Parsed values land in `req.validated`, and a
 * valid body also replaces `req.body`.
 */
export function validate(schemas: ValidationSchemas): RequestHandler {
  return (req, _res, next) => {
    const validated: ValidatedRequest = { ...req.validated };

    if (schemas.params) {
      const result = schemas.params.safeParse(req.params);
      if (!result.success) return next(toAppError('params', result.error));
      validated.params = result.data;
    }

    if (schemas.query) {
      const result = schemas.query.safeParse(req.query);
      if (!result.success) return next(toAppError('query', result.error));
      validated.query = result.data;
    }

    if (schemas.body) {
      const result = schemas.body.safeParse(req.body);
      if (!result.success) return next(toAppError('body', result.error));
      validated.body = result.data;
      req.body = result.data;
    }

    req.validated = validated;
    return next();
  };
}
