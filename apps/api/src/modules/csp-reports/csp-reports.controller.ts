import type { RequestHandler } from 'express';
import { logEvent } from '../../utils/logger.js';
import { normalizeCspReports } from './csp-reports.service.js';

/**
 * Receives a browser's CSP violation report and writes it to the log as one `csp.violation` line per violation. Always
 * 204, whatever the body: the browser neither needs nor reads an answer, and nothing is echoed back.
 */
export const receiveCspReport: RequestHandler = (req, res) => {
  for (const violation of normalizeCspReports(req.body)) {
    logEvent('warn', 'csp.violation', { requestId: req.requestId, ...violation });
  }
  res.status(204).end();
};
