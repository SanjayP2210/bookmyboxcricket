import {
  getBusinessPermissions,
  PLATFORM_PERMISSIONS,
  type AuthSession,
  type MembershipDto,
  type Permission,
  type PlatformWebsiteAuditEntryDto,
  type PlatformWebsiteDto,
} from '@bookmyboxcricket/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { filterNavigation } from '@/components/layout/navigation';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { describeActivity } from '@/features/platform/activity';
import { ownershipTransferOptions } from '@/features/platform/businesses/TransferOwnershipDialog';
import { PLATFORM_NAVIGATION } from '@/features/platform/platform-navigation';
import { ok } from '@/test/business-session';
import { jsonResponse, renderRoutes } from '@/test/render';
import { WebsiteDetailPage } from './WebsiteDetailPage';
import { describeWebsiteAuditChange } from './website-ui';

// Websites are served on subdomains of the deployment's root domain (PUBLIC_SITE_ROOT_DOMAIN at build time).
vi.mock('@/lib/site-host', () => ({ SITE_ROOT_DOMAIN: 'bookmybox.in', isSiteHost: () => false }));

const iso = '2030-01-01T10:00:00.000Z';
const priya = { id: 'u1', fullName: 'Priya Sharma', email: 'p@example.com' };

function platformSession(permissions: readonly Permission[] = PLATFORM_PERMISSIONS): AuthSession {
  return {
    csrfToken: 'csrf',
    user: { id: 'u1', fullName: 'Priya Sharma', email: 'p@example.com', platformRole: 'PLATFORM_SUPER_ADMIN', permissions: [...permissions], lastLoginAt: null },
    activeBusiness: null,
    businesses: [],
  };
}

function website(extra: Partial<PlatformWebsiteDto> = {}): PlatformWebsiteDto {
  return {
    id: 'w1',
    business: { id: 'b1', name: 'Sixers Arena', status: 'active' },
    slug: 'sixers-arena',
    hostname: null,
    status: 'PUBLISHED',
    hasPublishedSnapshot: true,
    hasUnpublishedChanges: false,
    publishedAt: iso,
    publishedBy: priya,
    unpublishedAt: null,
    unpublishedBy: null,
    suspendedAt: null,
    suspendedBy: null,
    suspensionReason: null,
    statusBeforeSuspension: null,
    createdAt: iso,
    updatedAt: iso,
    ...extra,
  };
}

function stubApi(session: AuthSession, initial: PlatformWebsiteDto = website()) {
  let site = initial;
  const calls: { method: string; url: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const body = init?.body ? (JSON.parse(String(init.body)) as unknown) : undefined;
      calls.push({ method, url, body });
      if (url.endsWith('/auth/me')) return ok(session);
      if (url.endsWith('/platform/websites/w1') && method === 'GET') return ok(site);
      if (url.endsWith('/suspend')) {
        site = { ...site, status: 'SUSPENDED', statusBeforeSuspension: site.status, suspensionReason: (body as { reason: string }).reason, suspendedAt: iso, suspendedBy: priya };
        return ok(site);
      }
      if (url.endsWith('/restore')) {
        site = { ...site, status: site.statusBeforeSuspension ?? 'DRAFT', statusBeforeSuspension: null, suspensionReason: null };
        return ok(site);
      }
      if (url.endsWith('/hostname')) {
        const hostname = (body as { hostname: string | null }).hostname;
        if (hostname === 'taken.bookmybox.in') return jsonResponse(409, { success: false, error: { code: 'CONFLICT', message: 'This hostname is already used by another website.' } });
        site = { ...site, hostname };
        return ok(site);
      }
      if (url.endsWith('/unpublish')) {
        site = { ...site, status: 'UNPUBLISHED', unpublishedAt: iso };
        return ok(site);
      }
      return jsonResponse(404, { success: false, error: { code: 'NOT_FOUND', message: 'Not found' } });
    }),
  );
  return calls;
}

const routes = [
  {
    path: '/platform/websites/:id',
    element: (
      <RequireAuth permission="platform.websites.view" redirectTo="/platform">
        <WebsiteDetailPage />
      </RequireAuth>
    ),
  },
  { path: '/platform', element: <p>Platform home</p> },
];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('platform website detail', () => {
  it('shows status and publishing details, and suspends with a required reason', async () => {
    const calls = stubApi(platformSession());
    renderRoutes(routes, '/platform/websites/w1');
    expect(await screen.findByRole('heading', { name: 'Sixers Arena' })).toBeTruthy();
    expect(screen.getAllByText('/sites/sixers-arena').length).toBeGreaterThan(0);
    expect(screen.getByText('Same as the live version')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Suspend website' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Suspend website' }));
    expect(await within(dialog).findByText(/at least 5 characters/)).toBeTruthy();
    expect(calls.some((call) => call.url.endsWith('/suspend'))).toBe(false);

    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: 'Reported for abuse' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Suspend website' }));
    expect(await screen.findByText('Suspended by the platform.')).toBeTruthy();
    expect(calls.find((call) => call.url.endsWith('/suspend'))?.body).toEqual({ reason: 'Reported for abuse' });
    expect(screen.getByText('Restore the website before publishing or unpublishing it.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Restore website' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Restore website' }));
    await waitFor(() => expect(screen.queryByText('Suspended by the platform.')).toBeNull());
    expect(calls.find((call) => call.url.endsWith('/restore'))?.body).toEqual({});
  });

  it('validates hostnames before saving and shows the server’s uniqueness error', async () => {
    const calls = stubApi(platformSession());
    renderRoutes(routes, '/platform/websites/w1');
    const input = await screen.findByLabelText('Hostname');
    expect(screen.getByText('For example sixers-arena.bookmybox.in')).toBeTruthy();

    fireEvent.change(input, { target: { value: 'https://sixers.in/book' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save hostname' }));
    expect(await screen.findByText(/without https:\/\/ or a path/)).toBeTruthy();
    expect(calls.some((call) => call.url.endsWith('/hostname'))).toBe(false);

    // External domains, the root and reserved names are refused before any request.
    for (const refused of ['sixers.in', 'bookmybox.in', 'www.bookmybox.in']) {
      fireEvent.change(input, { target: { value: refused } });
      fireEvent.click(screen.getByRole('button', { name: 'Save hostname' }));
      expect(await screen.findByText(/subdomain of bookmybox.in|platform’s own domain|reserved/)).toBeTruthy();
    }
    expect(calls.some((call) => call.url.endsWith('/hostname'))).toBe(false);

    fireEvent.change(input, { target: { value: 'taken.bookmybox.in' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save hostname' }));
    expect(await screen.findByText('This hostname is already used by another website.')).toBeTruthy();

    fireEvent.change(input, { target: { value: 'Sixers.BookMyBox.IN' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save hostname' }));
    expect(await screen.findByText('Hostname saved.')).toBeTruthy();
    expect(calls.filter((call) => call.url.endsWith('/hostname')).at(-1)?.body).toEqual({ hostname: 'sixers.bookmybox.in' });
  });

  it('confirms before unpublishing', async () => {
    const calls = stubApi(platformSession());
    renderRoutes(routes, '/platform/websites/w1');
    fireEvent.click(await screen.findByRole('button', { name: 'Unpublish' }));
    const dialog = await screen.findByRole('dialog');
    expect(calls.some((call) => call.url.endsWith('/unpublish'))).toBe(false);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Unpublish' }));
    await waitFor(() => expect(calls.some((call) => call.url.endsWith('/unpublish'))).toBe(true));
  });

  it('shows only the actions the admin’s permissions allow', async () => {
    stubApi(platformSession(['platform.dashboard.read', 'platform.websites.view']));
    renderRoutes(routes, '/platform/websites/w1');
    expect(await screen.findByRole('heading', { name: 'Sixers Arena' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Suspend website' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Publish/ })).toBeNull();
    expect(screen.queryByLabelText('Hostname')).toBeNull();
  });

  it('sends users without platform.websites.view away', async () => {
    const business = { ...platformSession(getBusinessPermissions('BUSINESS_OWNER')), user: { ...platformSession().user, platformRole: null, permissions: getBusinessPermissions('BUSINESS_OWNER') } };
    stubApi(business);
    renderRoutes(routes, '/platform/websites/w1');
    expect(await screen.findByText('Platform home')).toBeTruthy();
  });

  it('is in the platform navigation only with platform.websites.view', () => {
    const labels = (permissions: Permission[]) =>
      filterNavigation(PLATFORM_NAVIGATION, permissions).sections.flatMap((section) => section.items.map((item) => item.label));
    expect(labels([...PLATFORM_PERMISSIONS])).toContain('Websites');
    expect(labels(['platform.dashboard.read'])).not.toContain('Websites');
  });
});

describe('website audit text', () => {
  const entry = (extra: Partial<PlatformWebsiteAuditEntryDto>): PlatformWebsiteAuditEntryDto => ({
    id: 'a1',
    action: 'website.suspended',
    actor: priya,
    business: { id: 'b1', name: 'Sixers Arena' },
    source: 'platform',
    fromStatus: null,
    toStatus: null,
    hostname: null,
    previousOwner: null,
    newOwner: null,
    reason: null,
    createdAt: iso,
    ...extra,
  });

  it('describes status, hostname and ownership changes', () => {
    expect(describeWebsiteAuditChange(entry({ fromStatus: 'PUBLISHED', toStatus: 'SUSPENDED' }))).toBe('Published → Suspended');
    expect(describeWebsiteAuditChange(entry({ action: 'website.hostname_changed', hostname: { from: null, to: 'sixers.in' } }))).toBe('none → sixers.in');
    expect(
      describeWebsiteAuditChange(entry({ action: 'business.ownership_transferred', previousOwner: priya, newOwner: { ...priya, fullName: 'Zara Khan' } })),
    ).toBe('Priya Sharma → Zara Khan');
  });

  it('names the business on the dashboard activity feed', () => {
    const base = { id: 'x', actor: priya, target: null, business: { id: 'b1', name: 'Sixers Arena' }, createdAt: iso };
    expect(describeActivity({ ...base, action: 'website.suspended' })).toBe('Priya Sharma suspended the website of Sixers Arena');
    expect(describeActivity({ ...base, action: 'business.ownership_transferred' })).toBe('Priya Sharma transferred the ownership of Sixers Arena');
  });
});

describe('ownership transfer options', () => {
  const member = (id: string, role: MembershipDto['role'], extra: Partial<MembershipDto> = {}, userStatus: 'active' | 'disabled' = 'active'): MembershipDto => ({
    id,
    businessId: 'b1',
    user: { id: `user-${id}`, fullName: id, email: `${id}@example.com`, status: userStatus, passwordSet: true },
    role,
    status: 'active',
    createdAt: iso,
    updatedAt: iso,
    createdBy: null,
    ...extra,
  });

  it('offers active owners as the source and other active members with active accounts as the new owner', () => {
    const members = [
      member('owner', 'BUSINESS_OWNER'),
      member('staff', 'STAFF'),
      member('removed', 'STAFF', { status: 'disabled' }),
      member('locked', 'FACILITY_MANAGER', {}, 'disabled'),
      member('oldOwner', 'BUSINESS_OWNER', { status: 'disabled' }),
    ];
    const { owners, candidates } = ownershipTransferOptions(members, 'owner');
    expect(owners.map((m) => m.id)).toEqual(['owner']);
    expect(candidates.map((m) => m.id)).toEqual(['staff']);
    expect(ownershipTransferOptions(members, '').candidates.map((m) => m.id)).toEqual(['owner', 'staff']);
  });
});
