import type { ActiveBusiness, AuthUser } from '@bookmyboxcricket/shared';
import type { Types } from 'mongoose';

/** The business a request works in. Resolved on the server from the session; never from client input. */
export interface TenantContext {
  /** The business's _id: the tenantId every business query must filter on. */
  tenantId: Types.ObjectId;
  business: ActiveBusiness;
}

/** Set on the request by `requireAuth` from a verified server-side session; never from client input. */
export interface AuthContext {
  sessionId: string;
  csrfToken: string;
  /** `permissions` include the active business role's permissions, and only those of that business. */
  user: AuthUser;
  /** Null when the session has no active business, or the membership or business is no longer active. */
  tenant: TenantContext | null;
}

declare global {
  // Express's request type is declared in this global namespace; augmenting it is the supported extension point.
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}
