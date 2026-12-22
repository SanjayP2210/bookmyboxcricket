import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

declare global {
  // Express's request type is declared in this global namespace; augmenting it is the supported extension point.
  namespace Express {
    interface Request {
      /** Identifies this request in logs and in the `X-Request-Id` response header. */
      requestId?: string;
    }
  }
}

const SAFE_ID = /^[A-Za-z0-9._-]{8,64}$/;

/**
 * Gives every request an id, so a user's "it failed" can be matched to one log line. A caller's own `X-Request-Id` is
 * kept only if it is short and plain (it ends up in logs); otherwise a fresh one is made.
 */
export const requestId: RequestHandler = (req, res, next) => {
  const supplied = req.get('x-request-id');
  const id = supplied && SAFE_ID.test(supplied) ? supplied : randomUUID();
  req.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
};
