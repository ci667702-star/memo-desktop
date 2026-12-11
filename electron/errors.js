'use strict';

/**
 * Error with a stable machine code and a user-facing (Korean) message.
 * Only AppErrors are forwarded to the renderer verbatim; anything else is
 * reported as INTERNAL so internals never leak through IPC.
 */
class AppError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

const ErrorCodes = Object.freeze({
  VALIDATION: 'VALIDATION',
  NOT_FOUND: 'NOT_FOUND',
  LOCKED: 'LOCKED',
  APP_LOCKED: 'APP_LOCKED',
  TOO_MANY_TRIES: 'TOO_MANY_TRIES',
  VAULT_NOT_SET: 'VAULT_NOT_SET',
  VAULT_EXISTS: 'VAULT_EXISTS',
  BAD_PASSWORD: 'BAD_PASSWORD',
  INVALID_BACKUP: 'INVALID_BACKUP',
  DB_TOO_NEW: 'DB_TOO_NEW',
  IO: 'IO',
  CRYPTO: 'CRYPTO',
  FORBIDDEN: 'FORBIDDEN',
  INTERNAL: 'INTERNAL',
});

module.exports = { AppError, ErrorCodes };
