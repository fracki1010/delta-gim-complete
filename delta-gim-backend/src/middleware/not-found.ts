import type { RequestHandler } from 'express';

import { AppError } from '../errors/app-error.js';

/** Structured JSON 404 for any unmapped route, funneled through the error handler. */
export const notFound: RequestHandler = (req, _res, next) => {
  next(new AppError(404, 'NOT_FOUND', `Ruta ${req.method} ${req.originalUrl} no encontrada`));
};
