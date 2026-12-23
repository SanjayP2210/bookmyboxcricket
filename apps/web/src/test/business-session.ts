import { getBusinessPermissions, type AuthSession, type BusinessRole } from '@bookmyboxcricket/shared';
import { vi } from 'vitest';
import { jsonResponse } from './render';

/** A signed-in member of one business (Asia/Kolkata) with the role's permissions. */
export function businessSession(role: BusinessRole): AuthSession {
  return {
    csrfToken: 'csrf',
    user: { id: 'u1', fullName: 'Test User', email: 'u@example.com', platformRole: null, permissions: getBusinessPermissions(role), lastLoginAt: null },
    activeBusiness: { id: 'b1', name: 'Sixers Arena', role, timezone: 'Asia/Kolkata', currency: 'INR', bookingTimeStepMinutes: 30, bookingFirstSlotTime: '00:00', websiteAccessEnabled: true },
    businesses: [{ id: 'b1', name: 'Sixers Arena', role }],
  };
}

export const ok = (data: unknown, meta?: unknown) => jsonResponse(200, { success: true, data, ...(meta ? { meta } : {}) });

/** Stubs fetch: the session for `role`, then `handle`, else a 404 envelope. Returns the mock to inspect calls. */
export function stubBusinessApi(role: BusinessRole, handle: (url: string) => Response | undefined = () => undefined) {
  const fetchMock = vi.fn(async (url: string) => {
    if (url.endsWith('/auth/me')) return ok(businessSession(role));
    return handle(url) ?? jsonResponse(404, { success: false, error: { code: 'NOT_FOUND', message: 'Not found' } });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** The URLs fetched that contain `part`. */
export const fetchedUrls = (fetchMock: ReturnType<typeof stubBusinessApi>, part: string) =>
  fetchMock.mock.calls.map(([url]) => url).filter((url) => url.includes(part));
