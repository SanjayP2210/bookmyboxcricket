import { PLATFORM_PERMISSIONS } from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import { apiV1Router } from './index.js';

/**
 * An inventory of every route the API exposes and the guards in front of it, read from the router itself. A new route
 * that forgets authentication, a permission or tenant scoping fails here instead of shipping open.
 */

interface RouteInfo {
  methods: string[];
  path: string;
  /** Middleware names in the order they run, from the mount points down to the final handler. */
  chain: string[];
  handler: string;
}

interface LayerLike {
  name: string;
  handle: ((...args: never[]) => unknown) & { stack?: LayerLike[] };
  route?: { path: string; methods: Record<string, boolean>; stack: LayerLike[] };
}

function collect(stack: LayerLike[], inherited: string[], out: RouteInfo[]): void {
  const chain = [...inherited];
  for (const layer of stack) {
    if (layer.route) {
      const handlers = layer.route.stack.map((entry) => entry.name);
      out.push({
        methods: Object.keys(layer.route.methods).filter((method) => layer.route?.methods[method]).map((method) => method.toUpperCase()),
        path: layer.route.path,
        chain: [...chain, ...handlers],
        handler: handlers[handlers.length - 1] ?? '',
      });
    } else if (layer.handle.stack) {
      collect(layer.handle.stack, chain, out);
    } else {
      // A `use`d middleware applies to every route registered after it in this router.
      chain.push(layer.name);
    }
  }
}

const routes: RouteInfo[] = [];
collect((apiV1Router as unknown as { stack: LayerLike[] }).stack, [], routes);

/** Routes that are public on purpose, by their final handler. Everything else needs a session. */
const PUBLIC_HANDLERS = new Set([
  'login', // sign-in itself (rate limited)
  'logout', // clears its own cookie
  'forgotPassword',
  'resetPassword',
  'getHealth',
  'getLive', // monitors: liveness, no database
  'getReady', // monitors: readiness, answers 503 without the database
  'receiveCspReport', // browsers report policy violations (rate limited, logged only)
  'getPublicWebsite', // published websites only (rate limited)
  'getPublicSiteByHost',
  'getPublicReviews', // approved reviews only (rate limited)
  'submitPublicReview', // a visitor's review, stored as PENDING (rate limited)
  'getPublicSiteReviews',
  'submitPublicSiteReview',
]);

/**
 * Signed-in routes that need no permission: the caller's own account, and reading the active business's settings,
 * which every member needs (the booking interval). The settings route is still scoped to the session's business.
 */
const OWN_ACCOUNT_HANDLERS = new Set(['me', 'switchBusiness', 'changePassword', 'getBusinessSettings']);

const permissionOf = (route: RouteInfo): string[] =>
  route.chain.flatMap((name) => {
    const match = /^requirePermission\((.+)\)$/.exec(name);
    return match?.[1] ? [match[1]] : [];
  });

const label = (route: RouteInfo) => `${route.methods.join(',')} ${route.path} (${route.handler})`;

describe('API route guards', () => {
  it('finds the routes', () => {
    expect(routes.length).toBeGreaterThan(80);
  });

  it('every route is either deliberately public or behind a session', () => {
    const open = routes.filter((route) => !route.chain.includes('requireAuth') && !PUBLIC_HANDLERS.has(route.handler));
    expect(open.map(label)).toEqual([]);
  });

  it('the public routes are exactly the intended ones', () => {
    const publicRoutes = routes.filter((route) => !route.chain.includes('requireAuth')).map((route) => route.handler);
    expect(new Set(publicRoutes)).toEqual(PUBLIC_HANDLERS);
  });

  it('every signed-in route checks a permission, except the caller’s own account routes', () => {
    const unguarded = routes.filter(
      (route) => route.chain.includes('requireAuth') && permissionOf(route).length === 0 && !OWN_ACCOUNT_HANDLERS.has(route.handler),
    );
    expect(unguarded.map(label)).toEqual([]);
  });

  it('business routes are scoped to the session’s business; platform routes never are', () => {
    const platformPermissions = new Set<string>(PLATFORM_PERMISSIONS);
    const wrong = routes.filter((route) => {
      const permissions = permissionOf(route);
      if (permissions.length === 0) return false;
      const isPlatform = permissions.every((permission) => platformPermissions.has(permission));
      const isBusiness = permissions.every((permission) => !platformPermissions.has(permission));
      if (!isPlatform && !isBusiness) return true; // mixes both kinds
      return isBusiness ? !route.chain.includes('requireTenant') : route.chain.includes('requireTenant');
    });
    expect(wrong.map(label)).toEqual([]);
  });

  it('every request that changes data goes through the session check, which enforces the CSRF token', () => {
    const changing = routes.filter((route) => route.methods.some((method) => method !== 'GET' && method !== 'HEAD'));
    const withoutSession = changing.filter((route) => !route.chain.includes('requireAuth')).map((route) => route.handler);
    // Only sign-in, sign-out and the password-reset flow change data without a session (they have no CSRF token yet), and
    // the CSP report receiver, which only writes a log line, and visitors' website reviews (no account at all: stored as
    // PENDING, rate limited, never public until a business member approves them).
    expect(new Set(withoutSession)).toEqual(new Set(['login', 'logout', 'forgotPassword', 'resetPassword', 'receiveCspReport', 'submitPublicReview', 'submitPublicSiteReview']));
  });
});
