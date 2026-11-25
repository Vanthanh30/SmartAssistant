import { ERROR_CATALOG } from './errorCatalog.js';

export class AppError extends Error {
  constructor(status, code, message, details) {
    const resolvedDetails =
      details !== undefined
        ? details
        : message !== undefined && typeof message === 'object'
          ? message
          : undefined;
    const resolvedMessage =
      typeof message === 'string' && message.length > 0
        ? message
        : ERROR_CATALOG[code] || code;
    super(resolvedMessage);
    this.status = status;
    this.code = code;
    this.details = resolvedDetails;
  }
}
export const sendData = (req, res, data, status = 200) => res.status(status).json({ data, requestId: req.requestId });
