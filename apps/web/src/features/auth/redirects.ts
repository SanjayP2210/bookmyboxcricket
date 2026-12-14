import { hasPermission, type AuthUser } from '@bookmyboxcricket/shared';

/** Where a user lands after signing in, based on their server-granted permissions. */
export function getHomePath(user: AuthUser): string {
  return hasPermission(user.permissions, 'platform.dashboard.read') ? '/platform' : '/';
}

function isPlatformPath(path: string): boolean {
  return path === '/platform' || path.startsWith('/platform/') || path.startsWith('/platform?');
}

/**
 * The page to return to after signing in: the one the user was sent away from, if it is a same-app path they can
 * open. Anything else (external URLs, protocol-relative "//host", auth pages, areas they lack access to) goes home.
 */
export function resolvePostLoginPath(user: AuthUser, from: unknown): string {
  const home = getHomePath(user);
  if (typeof from !== 'string' || !from.startsWith('/') || from.startsWith('//') || from.includes('\\')) return home;
  if (/^\/(login|forgot-password|reset-password)(\/|\?|#|$)/.test(from)) return home;
  if (isPlatformPath(from) && !hasPermission(user.permissions, 'platform.dashboard.read')) return home;
  return from;
}

/** Reads `state.from` that the route guard passes to /login. */
export function getFromLocation(state: unknown): unknown {
  return typeof state === 'object' && state !== null && 'from' in state ? state.from : undefined;
}
