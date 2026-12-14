import type { AuthUser } from '@bookmyboxcricket/shared';

/** Set on the request by `requireAuth` from a verified server-side session; never from client input. */
export interface AuthContext {
  sessionId: string;
  csrfToken: string;
  user: AuthUser;
}

declare global {
  // Express's request type is declared in this global namespace; augmenting it is the supported extension point.
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}
