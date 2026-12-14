/** Security settings for platform authentication. Platform-wide, not per-business configuration. */
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export const AUTH_CONFIG = {
  /** Session without "Remember me": a browser-session cookie, and the server forgets it after this long. */
  sessionTtlMs: 12 * HOUR_MS,
  /** Session with "Remember me". */
  persistentSessionTtlMs: 30 * DAY_MS,
  /** One-time set/reset password links. */
  passwordLinkTtlMs: 60 * MINUTE_MS,
  rateLimits: {
    login: { windowMs: 15 * MINUTE_MS, perEmail: 5, perIp: 30 },
    forgotPassword: { windowMs: 15 * MINUTE_MS, perEmail: 3, perIp: 10 },
    resetPassword: { windowMs: 15 * MINUTE_MS, perIp: 20 },
    changePassword: { windowMs: 15 * MINUTE_MS, perUser: 5 },
  },
} as const;
