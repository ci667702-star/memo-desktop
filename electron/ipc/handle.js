'use strict';
const { ipcMain } = require('electron');
const { AppError, ErrorCodes } = require('../errors');

/**
 * Registers an invoke handler wrapped with a sender check and an error envelope:
 *   { ok: true, data } | { ok: false, error: { code, message } }
 * Only AppError messages (written for users) cross the bridge; anything else is
 * logged and reported generically.
 */
function createHandle({ logger, isTrustedSender }) {
  return function handle(channel, fn) {
    ipcMain.handle(channel, async (event, ...args) => {
      if (!isTrustedSender(event)) {
        logger.warn(`blocked IPC ${channel} from untrusted frame`);
        return { ok: false, error: { code: ErrorCodes.FORBIDDEN, message: '허용되지 않은 요청입니다.' } };
      }
      try {
        return { ok: true, data: await fn(...args) };
      } catch (err) {
        if (err instanceof AppError) return { ok: false, error: { code: err.code, message: err.message } };
        logger.error(`IPC ${channel} failed`, err);
        return {
          ok: false,
          error: { code: ErrorCodes.INTERNAL, message: '예기치 못한 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' },
        };
      }
    });
  };
}

module.exports = { createHandle };
