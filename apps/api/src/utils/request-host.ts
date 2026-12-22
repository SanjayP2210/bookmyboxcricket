import { normalizeRequestHost, siteLabelFromHost } from '@bookmyboxcricket/shared';
import type { Request } from 'express';
import { env } from '../config/env.js';

/**
 * The host the visitor asked for, normalised. Express reads `X-Forwarded-Host` only when `TRUST_PROXY` is on (Vercel,
 * whose edge sets it), otherwise the `Host` header. Either can be set by a client calling the API directly, so the
 * result only ever selects which *published* website is shown: it never grants access or scopes private data.
 */
export function requestHost(req: Request): string | null {
  return normalizeRequestHost(req.hostname);
}

/** The website label when the request was made to a business site host under the configured root, else null. */
export function requestSiteLabel(req: Request): string | null {
  const root = env.PUBLIC_SITE_ROOT_DOMAIN;
  const host = requestHost(req);
  return root && host ? siteLabelFromHost(host, root) : null;
}
