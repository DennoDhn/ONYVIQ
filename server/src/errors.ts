/** Errors with a stable code for clients and a message that may be shown to people. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export const unauthorized = () => new AppError(401, 'unauthorized', 'Bitte melde dich an.');
export const forbidden = (message = 'Keine Berechtigung', code = 'forbidden') => new AppError(403, code, message);
export const notFound = (message = 'Nicht gefunden.') => new AppError(404, 'not_found', message);
export const invalid = (message: string, extra: Record<string, unknown> = {}) => new AppError(400, 'invalid', message, extra);
export const conflict = (message: string, code = 'conflict') => new AppError(409, code, message);
export const limited = (message: string, waitMs: number, code = 'rate_limited') => new AppError(429, code, message, { waitMs: Math.ceil(waitMs) });
