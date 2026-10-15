/**
 * Expected domain failure carrying an HTTP status and a stable error code.
 * The central error handler maps it to the `{ error: { code, message, details? } }`
 * envelope; unexpected errors stay opaque 500s.
 */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}
