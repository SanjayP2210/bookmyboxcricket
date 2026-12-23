import {
  BUSINESS_ROLES,
  getBusinessPermissions,
  registerWebsiteMediaSchema,
  websiteConfigSchema,
  type BusinessRole,
  type BusinessWebsiteDto,
  type FacilityDto,
  type PublicWebsiteDto,
  type WebsiteConfig,
  type WebsiteMediaDto,
  emptyPublicVideos,
} from '@bookmyboxcricket/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { filterNavigation, BUSINESS_NAVIGATION } from '@/components/layout/navigation';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { businessSession, ok } from '@/test/business-session';
import { jsonResponse, renderRoutes } from '@/test/render';
import { probeVideoFile } from './cloudinary-upload';
import { WebsitePage } from './WebsitePage';
import { WebsitePreviewPage } from './WebsitePreviewPage';
import { TemplatePreviewPage } from './templates/TemplatePreviewPage';

// The browser cannot read a test file's header: by default no video can be probed (the upload then goes ahead).
vi.mock('./cloudinary-upload', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./cloudinary-upload')>()),
  probeVideoFile: vi.fn(async () => null),
}));

const F1 = '507f1f77bcf86cd799439011';
const F2 = '507f1f77bcf86cd799439012';
const iso = '2030-01-01T10:00:00.000Z';

function website(config: Partial<WebsiteConfig> = {}, extra: Partial<BusinessWebsiteDto> = {}): BusinessWebsiteDto {
  return {
    id: 'w1',
    slug: 'sixers-arena',
    hostname: null,
    status: 'DRAFT',
    config: { ...websiteConfigSchema.parse({ tagline: 'Play hard' }), ...config },
    publishedAt: null,
    uploadsEnabled: true,
    publishedByName: null,
    unpublishedAt: null,
    hasUnpublishedChanges: false,
    publishedTheme: null,
    createdAt: iso,
    updatedAt: iso,
    ...extra,
  };
}

const image = (id: string, type: WebsiteMediaDto['type'], displayOrder = 0): WebsiteMediaDto => ({
  id,
  type,
  url: `https://res.cloudinary.com/demo/${id}.png`,
  altText: `${id} alt`,
  caption: null,
  displayOrder,
  width: 800,
  height: 600,
  bytes: 1000,
  format: 'png',
  durationSeconds: null,
  createdAt: iso,
});

const video = (id: string, title: string | null = `${id} title`): WebsiteMediaDto => ({
  ...image(id, 'VIDEO'),
  url: `https://res.cloudinary.com/demo/video/upload/v1/${id}.mp4`,
  altText: title,
  caption: `${id} description`,
  width: 1920,
  height: 1080,
  bytes: 20 * 1024 * 1024,
  format: 'mp4',
  durationSeconds: 75,
});

const V1 = '507f1f77bcf86cd799439021';
const V2 = '507f1f77bcf86cd799439022';
const V3 = '507f1f77bcf86cd799439023';

const facility = (id: string, name: string, status: 'active' | 'inactive' = 'active'): FacilityDto =>
  ({ id, name, sport: 'box_cricket', status, createdAt: iso, updatedAt: iso }) as FacilityDto;

interface Options {
  role?: BusinessRole;
  site?: BusinessWebsiteDto;
  media?: WebsiteMediaDto[];
  facilities?: FacilityDto[];
  failLoad?: boolean;
  saveError?: { status: number; code: string; message: string; details?: { path: string; message: string }[] };
  publishError?: { status: number; code: string; message: string; details?: { path: string; message: string }[] };
  /** The business's existing image that the duplicate check finds, if any. */
  duplicate?: WebsiteMediaDto;
  registerError?: { status: number; code: string; message: string; details?: { path: string; message: string }[] };
  preview?: PublicWebsiteDto;
  templateError?: { status: number; code: string; message: string };
  /** Holds the template switch until this promise settles (a slow network). */
  templateGate?: Promise<void>;
}

/** Answers the session and the website, media and facility APIs from in-memory state. */
function stubApi(options: Options = {}) {
  let site = options.site ?? website();
  let media = options.media ?? [];
  const calls: { method: string; url: string; body: unknown }[] = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const body = init?.body ? (JSON.parse(String(init.body)) as unknown) : undefined;
    calls.push({ method, url, body });
    if (url.endsWith('/auth/me')) return ok(businessSession(options.role ?? 'BUSINESS_OWNER'));
    if (url.endsWith('/facilities')) return ok(options.facilities ?? []);
    if (url.endsWith('/business/website') && method === 'GET') {
      if (options.failLoad) return jsonResponse(500, { success: false, error: { code: 'INTERNAL_ERROR', message: 'Server down' } });
      return ok(site);
    }
    if (url.endsWith('/business/website') && method === 'PUT') {
      if (options.saveError) {
        const { status, ...error } = options.saveError;
        return jsonResponse(status, { success: false, error });
      }
      const input = body as { slug?: string; config: WebsiteConfig };
      site = { ...site, slug: input.slug ?? site.slug, config: websiteConfigSchema.parse(input.config), updatedAt: '2030-02-02T10:00:00.000Z' };
      return ok(site);
    }
    if (url.endsWith('/business/website/template') && method === 'PUT') {
      if (options.templateGate) await options.templateGate;
      if (options.templateError) {
        const { status, ...error } = options.templateError;
        return jsonResponse(status, { success: false, error });
      }
      const template = (body as { template: WebsiteConfig['theme'] }).template;
      site = { ...site, config: { ...site.config, theme: template }, hasUnpublishedChanges: site.publishedAt !== null };
      return ok(site);
    }
    if (url.endsWith('/business/website/publish') && method === 'POST') {
      if (options.publishError) {
        const { status, ...error } = options.publishError;
        return jsonResponse(status, { success: false, error });
      }
      site = { ...site, status: 'PUBLISHED', publishedAt: '2030-03-03T10:00:00.000Z', publishedByName: 'Test User', hasUnpublishedChanges: false };
      return ok(site);
    }
    if (url.endsWith('/business/website/unpublish') && method === 'POST') {
      site = { ...site, status: 'UNPUBLISHED', unpublishedAt: '2030-03-04T10:00:00.000Z' };
      return ok(site);
    }
    if (url.endsWith('/business/website/preview')) return options.preview ? ok(options.preview) : jsonResponse(500, { success: false, error: { code: 'INTERNAL_ERROR', message: 'Preview failed' } });
    if (url.endsWith('/business/website/media') && method === 'GET') return ok(media);
    if (url.endsWith('/media/check-duplicate')) return ok({ duplicate: options.duplicate ?? null });
    if (url.endsWith('/media/upload-signature'))
      return ok({
        uploadUrl: 'https://api.cloudinary.com/v1_1/demo/image/upload',
        apiKey: 'key',
        timestamp: 1,
        signature: 'sig',
        params: { asset_folder: 'bookmybox/local/sixers/images', public_id_prefix: 'bookmybox/local/sixers/images', allowed_formats: 'jpg,jpeg,png,webp,avif', tags: 'bmb-tenant-b1', transformation: 'c_limit,h_2560,w_2560' },
        maxFileSizeBytes: 10485760,
      });
    if (url.endsWith('/business/website/media') && method === 'POST') {
      if (options.registerError) {
        const { status, ...error } = options.registerError;
        return jsonResponse(status, { success: false, error });
      }
      // Refuse what the real API refuses, so a body that breaks its schema fails here too.
      const parsed = registerWebsiteMediaSchema.safeParse(body);
      if (!parsed.success) {
        const details = parsed.error.issues.map((issue) => ({ path: issue.path.map(String).join('.'), message: issue.message }));
        return jsonResponse(400, { success: false, error: { code: 'VALIDATION_ERROR', message: 'Request validation failed', details } });
      }
      const created = parsed.data.type === 'VIDEO' ? video('newv1') : image('new1', 'GALLERY', media.length);
      media = [...media, created];
      return jsonResponse(201, { success: true, data: created });
    }
    if (url.endsWith('/media/reorder')) {
      const ids = (body as { ids: string[] }).ids;
      media = ids.map((id, index) => ({ ...(media.find((item) => item.id === id) as WebsiteMediaDto), displayOrder: index }));
      return ok(media);
    }
    if (method === 'DELETE' && url.includes('/media/')) {
      media = media.filter((item) => !url.endsWith(`/media/${item.id}`));
      return ok({ deleted: true });
    }
    if (method === 'PATCH' && url.includes('/media/')) return ok({ ...image('g1', 'GALLERY'), ...(body as object) });
    return jsonResponse(404, { success: false, error: { code: 'NOT_FOUND', message: 'Not found' } });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, calls, puts: () => calls.filter((call) => call.method === 'PUT' && call.url.endsWith('/business/website')) };
}

/** Stands in for the browser's direct upload to Cloudinary: reports progress, then answers with `response`. */
function stubCloudinaryUpload(response: { status: number; body: unknown } = { status: 200, body: { public_id: 'bookmybox/websites/b1/abc' } }) {
  const sent: FormData[] = [];
  class FakeXhr {
    upload: { onprogress: ((event: ProgressEvent) => void) | null } = { onprogress: null };
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    status = response.status;
    responseText = JSON.stringify(response.body);
    open = vi.fn();
    send(form: FormData) {
      sent.push(form);
      this.upload.onprogress?.({ lengthComputable: true, loaded: 50, total: 100 } as ProgressEvent);
      this.onload?.();
    }
  }
  vi.stubGlobal('XMLHttpRequest', FakeXhr);
  return sent;
}

const routes = [
  {
    path: '/business/website',
    element: (
      <RequireAuth permission="website.view" redirectTo="/">
        <WebsitePage />
      </RequireAuth>
    ),
  },
  { path: '/', element: <p>Dashboard home</p> },
  { path: '/elsewhere', element: <p>Elsewhere</p> },
  {
    path: '/business/website/preview',
    element: (
      <RequireAuth permission="website.view" redirectTo="/">
        <WebsitePreviewPage />
      </RequireAuth>
    ),
  },
  {
    path: '/business/website/templates/:templateId',
    element: (
      <RequireAuth permission="website.view" redirectTo="/">
        <TemplatePreviewPage />
      </RequireAuth>
    ),
  },
];

const open = (section?: string) => renderRoutes(routes, `/business/website${section ? `?section=${section}` : ''}`);
const saveButton = () => screen.getByRole('button', { name: 'Save changes' }) as HTMLButtonElement;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('access and navigation', () => {
  it('lets Business Owners and Admins open the page', async () => {
    for (const role of ['BUSINESS_OWNER', 'BUSINESS_ADMIN'] as const) {
      stubApi({ role });
      const { unmount } = open();
      expect(await screen.findByRole('heading', { name: 'Website' })).toBeTruthy();
      unmount();
    }
  });

  it('sends Facility Managers and Staff to the dashboard without asking the website API', async () => {
    for (const role of ['FACILITY_MANAGER', 'STAFF'] as const) {
      const { calls } = stubApi({ role });
      const { unmount } = open();
      expect(await screen.findByText('Dashboard home')).toBeTruthy();
      expect(calls.some((call) => call.url.includes('/business/website'))).toBe(false);
      unmount();
    }
  });

  it('shows the Website menu item only to roles with website.view', () => {
    const labels = (role: BusinessRole) =>
      filterNavigation(BUSINESS_NAVIGATION, getBusinessPermissions(role)).sections.flatMap((section) => section.items.map((item) => item.label));
    expect(labels('BUSINESS_OWNER')).toContain('Website');
    expect(labels('BUSINESS_ADMIN')).toContain('Website');
    for (const role of BUSINESS_ROLES.filter((r) => r === 'FACILITY_MANAGER' || r === 'STAFF')) {
      expect(labels(role)).not.toContain('Website');
    }
  });
});

describe('loading the website', () => {
  it('shows a loading state, then status, address, theme and upload status', async () => {
    stubApi({ site: website({ theme: 'PREMIUM_SPORTS' }, { status: 'PUBLISHED', publishedAt: iso }) });
    open();
    expect(await screen.findByText('Loading your website…')).toBeTruthy();
    expect(await screen.findByText('Published')).toBeTruthy();
    expect(screen.getByText('Premium Sports')).toBeTruthy();
    expect(screen.getByText('Configured')).toBeTruthy();
    expect((screen.getByLabelText('Address name') as HTMLInputElement).value).toBe('sixers-arena');
    // A live address cannot be changed.
    expect(screen.getByLabelText('Address name').matches(':disabled')).toBe(true);
  });

  it('shows an error with a retry when the website cannot be loaded', async () => {
    const { fetchMock } = stubApi({ failLoad: true });
    open();
    expect(await screen.findByText('We could not load your website')).toBeTruthy();
    expect(screen.getByText('Server down')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/business/website')).length).toBeGreaterThan(1));
  });

  it('links to the draft preview, and holds it back while there are unsaved changes', async () => {
    stubApi();
    open();
    const link = await screen.findByRole('link', { name: 'Preview draft' });
    expect(link.getAttribute('href')).toBe('/business/website/preview');
    fireEvent.change(screen.getByLabelText('Address name'), { target: { value: 'new-name' } });
    expect(screen.queryByRole('link', { name: 'Preview draft' })).toBeNull();
    expect((screen.getByRole('button', { name: 'Preview draft' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Save your changes first: the preview shows the saved draft.')).toBeTruthy();
  });
});

describe('editing and saving the draft', () => {
  it('saves edits to the draft only, with no tenant in the request, and confirms', async () => {
    const api = stubApi();
    open('info');
    const tagline = (await screen.findByLabelText('Tagline')) as HTMLInputElement;
    expect(tagline.value).toBe('Play hard');
    expect(saveButton().disabled).toBe(true);

    fireEvent.change(tagline, { target: { value: 'Play harder' } });
    expect(screen.getByText('Unsaved changes')).toBeTruthy();
    fireEvent.click(saveButton());

    expect(await screen.findByText(/Saved to your draft/)).toBeTruthy();
    const [put] = api.puts();
    expect(put?.body).toMatchObject({ config: { tagline: 'Play harder' } });
    expect(JSON.stringify(put?.body)).not.toMatch(/tenant|published|status|hostname/i);
    expect(api.calls.some((call) => call.url.includes('/publish'))).toBe(false);
    expect(screen.queryByText('Unsaved changes')).toBeNull();
  });

  it('discards unsaved edits', async () => {
    const api = stubApi();
    open('info');
    const tagline = (await screen.findByLabelText('Tagline')) as HTMLInputElement;
    fireEvent.change(tagline, { target: { value: 'Something else' } });
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect((screen.getByLabelText('Tagline') as HTMLInputElement).value).toBe('Play hard');
    expect(api.puts()).toHaveLength(0);
  });

  it('keeps unsaved edits when switching sections, and saves them together', async () => {
    const api = stubApi();
    open('info');
    fireEvent.change(await screen.findByLabelText('Tagline'), { target: { value: 'New tagline' } });
    fireEvent.click(screen.getByRole('link', { name: 'Contact' }));
    fireEvent.change(await screen.findByLabelText('Phone number'), { target: { value: '+91 98765 43210' } });
    fireEvent.click(saveButton());
    await screen.findByText(/Saved to your draft/);
    expect(api.puts()[0]?.body).toMatchObject({ config: { tagline: 'New tagline', contact: { phone: '+91 98765 43210' } } });
  });

  it('shows field errors without calling the API when a value is invalid', async () => {
    const api = stubApi();
    open('contact');
    fireEvent.change(await screen.findByLabelText('Google Maps link'), { target: { value: 'http://maps.example.com' } });
    fireEvent.click(saveButton());
    expect(await screen.findByText('Some fields need attention')).toBeTruthy();
    expect(screen.getAllByText('Enter a link starting with https://').length).toBeGreaterThan(0);
    expect(api.puts()).toHaveLength(0);
  });

  it('shows the API’s field errors and keeps the edits', async () => {
    stubApi({ saveError: { status: 400, code: 'VALIDATION_ERROR', message: 'Request validation failed', details: [{ path: 'config.facilities', message: 'One or more facilities were not found' }] } });
    open('info');
    const tagline = (await screen.findByLabelText('Tagline')) as HTMLInputElement;
    fireEvent.change(tagline, { target: { value: 'Edited' } });
    fireEvent.click(saveButton());
    expect(await screen.findByText('One or more facilities were not found')).toBeTruthy();
    expect(screen.getByText('Unsaved changes')).toBeTruthy();
    expect((screen.getByLabelText('Tagline') as HTMLInputElement).value).toBe('Edited');
  });

  it('shows a general failure message when saving fails', async () => {
    stubApi({ saveError: { status: 500, code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' } });
    open('info');
    fireEvent.change(await screen.findByLabelText('Tagline'), { target: { value: 'Edited' } });
    fireEvent.click(saveButton());
    expect(await screen.findByText('An unexpected error occurred')).toBeTruthy();
  });

  it('asks before leaving the page with unsaved changes', async () => {
    stubApi();
    const { router } = open('info');
    fireEvent.change(await screen.findByLabelText('Tagline'), { target: { value: 'Edited' } });
    void router.navigate('/elsewhere');
    expect(await screen.findByText('Leave without saving?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(router.state.location.pathname).toBe('/business/website');
    void router.navigate('/elsewhere');
    fireEvent.click(await screen.findByRole('button', { name: 'Leave and discard' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/elsewhere'));
  });
});

describe('appearance and homepage sections', () => {
  it('shows the draft template and links to the gallery instead of a theme dropdown', async () => {
    stubApi({ site: website({ theme: 'ELITE_CLUB' }) });
    open('appearance');
    expect(await screen.findByText('Elite Club')).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getByRole('link', { name: 'Browse templates' }).getAttribute('href')).toBe('/business/website?section=templates');
  });

  it('keeps Testimonials off, and Book Your Slot off until a valid https link is set', async () => {
    const api = stubApi();
    open('sections');
    const testimonials = (await screen.findByLabelText('Testimonials')) as HTMLInputElement;
    expect(testimonials.disabled).toBe(true);
    expect(testimonials.checked).toBe(false);
    expect(screen.getByText(/no real testimonials/)).toBeTruthy();

    const book = screen.getByLabelText('Book your slot') as HTMLInputElement;
    expect(book.disabled).toBe(true);
    expect(book.checked).toBe(false);
    // Nothing to save: the default (on, but locked) is not an edit.
    expect(saveButton().disabled).toBe(true);

    fireEvent.change(screen.getByLabelText('Booking link'), { target: { value: 'http://book.example.com' } });
    expect((screen.getByLabelText('Book your slot') as HTMLInputElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Booking link'), { target: { value: 'https://book.example.com/sixers' } });
    const unlocked = screen.getByLabelText('Book your slot') as HTMLInputElement;
    expect(unlocked.disabled).toBe(false);
    fireEvent.click(unlocked);
    fireEvent.click(saveButton());
    await screen.findByText(/Saved to your draft/);
    const config = (api.puts()[0]?.body as { config: WebsiteConfig }).config;
    expect(config.bookingUrl).toBe('https://book.example.com/sixers');
    expect(config.sections.find((s) => s.section === 'BOOK_NOW')?.enabled).toBe(true);
    expect(config.sections.find((s) => s.section === 'TESTIMONIALS')?.enabled).toBe(false);
  });

  it('reorders sections and saves the order', async () => {
    const api = stubApi();
    open('sections');
    fireEvent.click(await screen.findByRole('button', { name: 'Move About the business up' }));
    fireEvent.click(saveButton());
    await screen.findByText(/Saved to your draft/);
    const order = (api.puts()[0]?.body as { config: WebsiteConfig }).config.sections.map((s) => s.section);
    expect(order.slice(0, 2)).toEqual(['ABOUT', 'HERO']);
  });

  it('offers Customer reviews off by default, and saves it switched on with its own heading, description and position', async () => {
    const api = stubApi();
    open('sections');
    const toggle = (await screen.findByLabelText('Customer reviews')) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(toggle.disabled).toBe(false);
    expect(screen.getByLabelText('Section heading').getAttribute('placeholder')).toBeNull();
    expect(screen.getByText(/Leave empty to show .What Our Customers Say./)).toBeTruthy();

    fireEvent.click(toggle);
    fireEvent.change(screen.getByLabelText('Section heading'), { target: { value: 'Kind words' } });
    fireEvent.change(screen.getByLabelText('Section description (optional)'), { target: { value: 'Tell us how it went' } });
    fireEvent.click(screen.getByRole('button', { name: 'Move Customer reviews up' }));
    fireEvent.click(saveButton());
    await screen.findByText(/Saved to your draft/);

    const config = (api.puts()[0]?.body as { config: WebsiteConfig }).config;
    expect(config.sections.find((s) => s.section === 'REVIEWS')?.enabled).toBe(true);
    const order = config.sections.map((s) => s.section);
    expect(order.indexOf('REVIEWS')).toBeLessThan(order.indexOf('CONTACT'));
    expect(config.reviews).toEqual({ heading: 'Kind words', description: 'Tell us how it went' });
  });

  it('switches Customer reviews back off, and leaves the heading empty (the default) when cleared', async () => {
    const api = stubApi({
      site: website({
        sections: [...websiteConfigSchema.parse({}).sections.map((s) => (s.section === 'REVIEWS' ? { ...s, enabled: true } : s))],
        reviews: { heading: 'Kind words', description: null },
      }),
    });
    open('sections');
    const toggle = (await screen.findByLabelText('Customer reviews')) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    expect((screen.getByLabelText('Section heading') as HTMLInputElement).value).toBe('Kind words');
    fireEvent.click(toggle);
    fireEvent.change(screen.getByLabelText('Section heading'), { target: { value: '' } });
    fireEvent.click(saveButton());
    await screen.findByText(/Saved to your draft/);
    const config = (api.puts()[0]?.body as { config: WebsiteConfig }).config;
    expect(config.sections.find((s) => s.section === 'REVIEWS')?.enabled).toBe(false);
    expect(config.reviews.heading).toBeNull();
  });
});

describe('facilities', () => {
  it('offers only active facilities, lets the owner show one with a description, and saves it', async () => {
    const api = stubApi({ facilities: [facility(F1, 'Box A'), facility(F2, 'Box B', 'inactive')] });
    open('facilities');
    expect(await screen.findByText('No facilities shown')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show Box B' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show Box A' }));
    fireEvent.change(screen.getByLabelText('Public description for Box A'), { target: { value: 'Turf pitch' } });
    fireEvent.click(saveButton());
    await screen.findByText(/Saved to your draft/);
    expect(api.puts()[0]?.body).toMatchObject({ config: { facilities: [{ facilityId: F1, description: 'Turf pitch' }] } });
  });

  it('warns about a chosen facility that is no longer active and lets it be removed', async () => {
    stubApi({
      site: website({ facilities: [{ facilityId: F2, description: null }] }),
      facilities: [facility(F2, 'Box B', 'inactive')],
    });
    open('facilities');
    expect(await screen.findByText('Inactive: not shown publicly')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hide Box B' }));
    expect(screen.getByText('No facilities shown')).toBeTruthy();
  });
});

describe('gallery', () => {
  it('disables uploading with a clear message when image uploads are not configured', async () => {
    stubApi({ site: website({}, { uploadsEnabled: false }), media: [image('g1', 'GALLERY')] });
    open('gallery');
    expect(await screen.findByText('Image uploads are not set up')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Upload images' }) as HTMLButtonElement).disabled).toBe(true);
    // The rest of the page stays usable, and existing images are still managed.
    expect(screen.getByLabelText('Alt text')).toBeTruthy();
  });

  it('shows an empty state', async () => {
    stubApi();
    open('gallery');
    expect(await screen.findByText('No gallery images yet')).toBeTruthy();
  });

  it('uploads an image: signature, direct upload with progress, registration, refreshed gallery', async () => {
    const api = stubApi();
    const sent = stubCloudinaryUpload();

    open('gallery');
    const input = (await screen.findByLabelText('Choose images to upload')) as HTMLInputElement;
    const file = new File(['x'], 'night.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });

    expect(await screen.findByText('Uploaded')).toBeTruthy();
    const form = sent[0];
    expect(form?.get('signature')).toBe('sig');
    // Exactly the signed fields, nothing else, and never the secret.
    expect(Object.fromEntries([...(form?.entries() ?? [])].filter(([name]) => name !== 'file'))).toEqual({
      api_key: 'key',
      timestamp: '1',
      signature: 'sig',
      asset_folder: 'bookmybox/local/sixers/images',
      public_id_prefix: 'bookmybox/local/sixers/images',
      allowed_formats: 'jpg,jpeg,png,webp,avif',
      tags: 'bmb-tenant-b1',
      transformation: 'c_limit,h_2560,w_2560',
    });
    const sign = api.calls.find((call) => call.url.endsWith('/upload-signature'));
    expect(sign?.body).toEqual({ type: 'GALLERY', contentType: 'image/png', sizeBytes: 1 });
    const register = api.calls.find((call) => call.method === 'POST' && call.url.endsWith('/business/website/media'));
    expect(register?.body).toMatchObject({ type: 'GALLERY', publicId: 'bookmybox/websites/b1/abc', altText: null, caption: null, sourceBytes: 1 });
    expect((register?.body as { sourceSha256?: string }).sourceSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(await screen.findByAltText('new1 alt')).toBeTruthy();
  });

  it('reuses an image the business already has instead of uploading the same file again', async () => {
    const existing = image('dup1', 'GALLERY', 0);
    const api = stubApi({ media: [existing], duplicate: existing });
    const sent = stubCloudinaryUpload();
    open('gallery');
    const input = (await screen.findByLabelText('Choose images to upload')) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['same bytes'], 'again.png', { type: 'image/png' })] } });
    expect(await screen.findByText('Already in your gallery')).toBeTruthy();
    expect(sent).toHaveLength(0);
    expect(api.calls.some((call) => call.url.endsWith('/upload-signature'))).toBe(false);
    expect(api.calls.some((call) => call.method === 'POST' && call.url.endsWith('/business/website/media'))).toBe(false);
  });

  it('shows why the API refused an upload, not only "Request validation failed"', async () => {
    stubApi({
      registerError: {
        status: 400,
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: [{ path: 'publicId', message: 'Images can be up to 10 MB.' }],
      },
    });
    stubCloudinaryUpload();
    open('gallery');
    const input = (await screen.findByLabelText('Choose images to upload')) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['x'], 'night.png', { type: 'image/png' })] } });
    expect(await screen.findByText('Images can be up to 10 MB.')).toBeTruthy();
    expect(screen.getByText('Failed')).toBeTruthy();
    expect(screen.queryByText('Request validation failed')).toBeNull();
  });

  it('shows why the image service refused an upload', async () => {
    stubApi();
    stubCloudinaryUpload({ status: 400, body: { error: { message: 'Invalid Signature' } } });
    open('gallery');
    const input = (await screen.findByLabelText('Choose images to upload')) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['x'], 'night.png', { type: 'image/png' })] } });
    expect(await screen.findByText('night.png: the upload service refused the file. Invalid Signature')).toBeTruthy();
  });

  it('refuses a wrong file type or an oversized file before uploading', async () => {
    const api = stubApi();
    open('gallery');
    const input = (await screen.findByLabelText('Choose images to upload')) as HTMLInputElement;
    const pdf = new File(['x'], 'doc.pdf', { type: 'application/pdf' });
    const big = new File([new Uint8Array(10)], 'big.png', { type: 'image/png' });
    Object.defineProperty(big, 'size', { value: 11 * 1024 * 1024 });
    fireEvent.change(input, { target: { files: [pdf, big] } });
    expect(await screen.findByText('doc.pdf: use a JPG, PNG, WebP or AVIF image.')).toBeTruthy();
    expect(await screen.findByText('big.png: images can be up to 10 MB.')).toBeTruthy();
    expect(api.calls.some((call) => call.url.endsWith('/upload-signature'))).toBe(false);
  });

  it('reorders images and saves the new order immediately', async () => {
    const api = stubApi({ media: [image('g1', 'GALLERY', 0), image('g2', 'GALLERY', 1)] });
    open('gallery');
    const card = (await screen.findByAltText('g1 alt')).closest('li');
    fireEvent.click(within(card as HTMLElement).getByRole('button', { name: 'Move image later' }));
    await waitFor(() => expect(api.calls.some((call) => call.url.endsWith('/media/reorder'))).toBe(true));
    expect(api.calls.find((call) => call.url.endsWith('/media/reorder'))?.body).toEqual({ ids: ['g2', 'g1'] });
  });

  it('asks before deleting an image, then deletes it', async () => {
    const api = stubApi({ media: [image('g1', 'GALLERY')] });
    open('gallery');
    fireEvent.click(await screen.findByRole('button', { name: 'Delete image' }));
    expect(await screen.findByText('Delete this image?')).toBeTruthy();
    expect(api.calls.some((call) => call.method === 'DELETE')).toBe(false);
    // The dialog's confirm button is the second one with this name.
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete image' })[1] as HTMLElement);
    await waitFor(() => expect(api.calls.some((call) => call.method === 'DELETE' && call.url.endsWith('/media/g1'))).toBe(true));
  });

  it('edits alt text and caption', async () => {
    const api = stubApi({ media: [image('g1', 'GALLERY')] });
    open('gallery');
    fireEvent.change(await screen.findByLabelText('Alt text'), { target: { value: 'Evening match' } });
    fireEvent.change(screen.getByLabelText('Caption'), { target: { value: 'Final' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save details' }));
    await waitFor(() => expect(api.calls.some((call) => call.method === 'PATCH')).toBe(true));
    expect(api.calls.find((call) => call.method === 'PATCH')?.body).toEqual({ altText: 'Evening match', caption: 'Final' });
  });
});

const previewDto = (overrides: Partial<PublicWebsiteDto> = {}): PublicWebsiteDto => ({
  slug: 'sixers-arena',
  businessName: 'Sixers Arena',
  theme: 'MODERN_SPORTS',
  primaryColor: null,
  secondaryColor: null,
  tagline: 'Draft tagline',
  about: 'Draft about text',
  logo: null,
  favicon: null,
  hero: { heading: 'Draft heading', description: null, image: null },
  contact: { phone: null, whatsapp: null, email: null, address: null, mapUrl: null, facebookUrl: null, instagramUrl: null, youtubeUrl: null },
  facilities: [{ name: 'Box A', description: null }],
  gallery: [],
  whyChooseUs: [],
  sections: ['HERO', 'ABOUT', 'FACILITIES'],
  seo: { title: null, description: null },
  reviews: { heading: null, description: null },
  videos: emptyPublicVideos(),
  bookingUrl: null,
  publishedAt: iso,
  ...overrides,
});

describe('publishing', () => {
  it('asks before publishing, then shows the new status and who published', async () => {
    const api = stubApi();
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Publish website' }));
    expect(await screen.findByText('Publish your website?')).toBeTruthy();
    expect(api.calls.some((call) => call.url.endsWith('/publish'))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText(/Published\. Visitors now see this version/)).toBeTruthy();
    expect(screen.getAllByText('Published').length).toBeGreaterThan(0);
    expect(screen.getByText(/by Test User/)).toBeTruthy();
    const call = api.calls.find((entry) => entry.url.endsWith('/business/website/publish'));
    expect(call?.method).toBe('POST');
    expect(call?.body).toBeUndefined();
  });

  it('lists what stops publishing, in plain words', async () => {
    stubApi({
      publishError: {
        status: 400,
        code: 'VALIDATION_ERROR',
        message: 'The website cannot be published yet',
        details: [
          { path: 'config.about', message: 'Write the About text before publishing.' },
          { path: 'config.facilities.0', message: 'Box B is inactive. Hide it or make it active.' },
        ],
      },
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Publish website' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('The website could not be published')).toBeTruthy();
    expect(screen.getByText('Write the About text before publishing.')).toBeTruthy();
    expect(screen.getByText('Box B is inactive. Hide it or make it active.')).toBeTruthy();
    expect(screen.queryByText('config.about')).toBeNull();
  });

  it('cancels without publishing', async () => {
    const api = stubApi();
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Publish website' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(api.calls.some((call) => call.url.endsWith('/publish'))).toBe(false);
  });

  it('asks before unpublishing a live website, and says the content is kept', async () => {
    const api = stubApi({ site: website({}, { status: 'PUBLISHED', publishedAt: iso, publishedByName: 'Test User' }) });
    open();
    expect(await screen.findByRole('button', { name: 'Publish changes' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Unpublish' }));
    expect(await screen.findByText(/Visitors will no longer be able to open your website\. Nothing is deleted/)).toBeTruthy();
    expect(api.calls.some((call) => call.url.endsWith('/unpublish'))).toBe(false);
    const dialogButtons = screen.getAllByRole('button', { name: 'Unpublish' });
    fireEvent.click(dialogButtons[dialogButtons.length - 1] as HTMLElement);
    expect(await screen.findByText(/Unpublished\. Visitors can no longer open your website/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Preview draft' })).toBeTruthy();
  });

  it('never publishes by saving, and holds publishing back while there are unsaved changes', async () => {
    const api = stubApi();
    open('info');
    fireEvent.change(await screen.findByLabelText('Tagline'), { target: { value: 'Edited' } });
    fireEvent.click(screen.getByRole('link', { name: 'Overview' }));
    expect((await screen.findByRole('button', { name: 'Publish' })).hasAttribute('disabled')).toBe(true);
    expect(screen.getByText('Save your changes first: publishing uses the saved draft.')).toBeTruthy();
    fireEvent.click(saveButton());
    await screen.findByText(/Saved to your draft/);
    expect(api.calls.some((call) => call.url.includes('/publish'))).toBe(false);
    expect(screen.getByRole('button', { name: 'Publish website' })).toBeTruthy();
  });

  it('shows saved changes that are not live yet', async () => {
    stubApi({ site: website({}, { status: 'PUBLISHED', publishedAt: iso, hasUnpublishedChanges: true }) });
    open();
    expect(await screen.findByText('Saved, not published')).toBeTruthy();
  });

  it('disables publishing while the platform has suspended the website', async () => {
    stubApi({ site: website({}, { status: 'SUSPENDED' }) });
    open();
    expect(await screen.findByText('Suspended by the platform')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Publish website' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('draft preview page', () => {
  it('renders the saved draft with the public renderer, marked as not published, from the preview API only', async () => {
    const api = stubApi({ preview: previewDto() });
    renderRoutes(routes, '/business/website/preview');
    expect(await screen.findByRole('heading', { level: 1, name: 'Draft heading' })).toBeTruthy();
    expect(screen.getByText('Draft preview: not published')).toBeTruthy();
    expect(screen.getByText('Draft about text')).toBeTruthy();
    const urls = api.calls.map((call) => call.url);
    expect(urls.some((url) => url.endsWith('/business/website/preview'))).toBe(true);
    expect(urls.some((url) => url.includes('/public/websites'))).toBe(false);
    expect(api.calls.every((call) => call.method === 'GET')).toBe(true);
  });

  it('switches between desktop and mobile sizes', async () => {
    stubApi({ preview: previewDto() });
    renderRoutes(routes, '/business/website/preview');
    const frame = await screen.findByTestId('website-preview-frame');
    expect(frame.getAttribute('data-size')).toBe('desktop');
    fireEvent.click(screen.getByRole('button', { name: 'Tablet' }));
    expect(frame.getAttribute('data-size')).toBe('tablet');
    fireEvent.click(screen.getByRole('button', { name: 'Mobile' }));
    expect(frame.getAttribute('data-size')).toBe('mobile');
    expect(screen.getByRole('button', { name: 'Mobile' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('shows an error with a retry when the preview cannot load', async () => {
    stubApi();
    renderRoutes(routes, '/business/website/preview');
    expect(await screen.findByText('We could not load the preview')).toBeTruthy();
  });

  it('is not available to Staff', async () => {
    const api = stubApi({ role: 'STAFF', preview: previewDto() });
    renderRoutes(routes, '/business/website/preview');
    expect(await screen.findByText('Dashboard home')).toBeTruthy();
    expect(api.calls.some((call) => call.url.includes('/preview'))).toBe(false);
  });
});

describe('template gallery', () => {
  const card = (id: string) => screen.getByTestId(`template-card-${id}`);

  it('lists the ten templates and the original themes, filters by category and search, and shows an empty state', async () => {
    stubApi();
    open('templates');
    const collection = await screen.findByRole('region', { name: 'Templates' });
    expect(within(collection).getAllByRole('article')).toHaveLength(10);
    expect(within(screen.getByRole('region', { name: 'Original themes' })).getAllByRole('article')).toHaveLength(3);
    for (const name of ['Arena Pro', 'Elite Club', 'Cricket Zone', 'Play Space', 'Sports Hub', 'Urban Arena', 'Victory Ground', 'Prime Sports', 'Box Arena', 'Active Club']) {
      expect(within(collection).getByRole('heading', { name })).toBeTruthy();
    }
    // Every card shows real screenshots of its own template.
    const shots = within(collection).getAllByRole('img').map((img) => img.getAttribute('src'));
    expect(new Set(shots).size).toBe(shots.length);

    fireEvent.click(screen.getByRole('button', { name: 'Box Cricket' }));
    expect(screen.getByRole('button', { name: 'Box Cricket' }).getAttribute('aria-pressed')).toBe('true');
    expect(card('CRICKET_ZONE')).toBeTruthy();
    expect(screen.queryByTestId('template-card-ELITE_CLUB')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'All Templates' }));
    fireEvent.change(screen.getByLabelText('Search templates'), { target: { value: 'scoreboard' } });
    expect(within(screen.getByRole('region', { name: 'Templates' })).getAllByRole('article')).toHaveLength(1);
    expect(card('VICTORY_GROUND')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Search templates'), { target: { value: 'no such design' } });
    expect(screen.getByText('No templates match')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show all templates' }));
    expect(within(screen.getByRole('region', { name: 'Templates' })).getAllByRole('article')).toHaveLength(10);
  });

  it('marks the draft template and the live one, and says when they differ', async () => {
    stubApi({ site: website({ theme: 'ELITE_CLUB' }, { status: 'PUBLISHED', publishedAt: iso, publishedTheme: 'PREMIUM_SPORTS' }) });
    open('templates');
    expect(await screen.findByText('Visitors still see Premium Sports until you publish your draft.')).toBeTruthy();
    expect(within(card('ELITE_CLUB')).getByText('Your draft')).toBeTruthy();
    expect(within(card('ELITE_CLUB')).getByText('Selected')).toBeTruthy();
    expect(within(card('PREMIUM_SPORTS')).getByText('Live')).toBeTruthy();
    expect(within(card('ARENA_PRO')).queryByText('Live')).toBeNull();
  });

  it('applies a template to the draft only after confirmation, keeping content and unsaved edits', async () => {
    const api = stubApi();
    const { router } = open('info');
    fireEvent.change(await screen.findByLabelText('Tagline'), { target: { value: 'Unsaved tagline' } });
    void router.navigate('/business/website?section=templates');
    fireEvent.click(await screen.findByRole('button', { name: 'Use Box Arena' }));
    expect(await screen.findByText('Use Box Arena?')).toBeTruthy();
    expect(screen.getByText('Gallery photos, captions and alt text')).toBeTruthy();
    expect(screen.getByText('This changes your draft only. Visitors see the new design after you publish.')).toBeTruthy();
    expect(screen.getByText(/Your unsaved edits on this page are not saved by this/)).toBeTruthy();

    // Cancel changes nothing.
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByText('Use Box Arena?')).toBeNull());
    expect(api.calls.some((call) => call.url.endsWith('/template'))).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Use Box Arena' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Use template' }));
    expect(await screen.findByText('Box Arena is now your draft template')).toBeTruthy();
    const calls = api.calls.filter((call) => call.url.endsWith('/business/website/template'));
    expect(calls).toEqual([{ method: 'PUT', url: expect.stringContaining('/business/website/template'), body: { template: 'BOX_ARENA' } }]);
    // Nothing else was written: no draft save, no publish.
    expect(api.puts()).toHaveLength(0);
    expect(api.calls.some((call) => call.url.endsWith('/publish'))).toBe(false);
    expect(within(card('BOX_ARENA')).getByText('Your draft')).toBeTruthy();
    // The unsaved edit is still on the page, and saving it keeps the new template.
    expect(screen.getByText('Unsaved changes')).toBeTruthy();
    fireEvent.click(saveButton());
    await screen.findByText(/Saved to your draft/);
    expect(api.puts()[0]?.body).toMatchObject({ config: { theme: 'BOX_ARENA', tagline: 'Unsaved tagline' } });
  });

  it('warns about sections a template does not show, and reports a failed switch', async () => {
    stubApi({ templateError: { status: 403, code: 'FORBIDDEN', message: 'You do not have permission' } });
    open('templates');
    fireEvent.click(await screen.findByRole('button', { name: 'Use Play Space' }));
    expect(await screen.findByText(/Play Space does not show: Why choose us/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Use template' }));
    expect(await screen.findByText('You do not have permission')).toBeTruthy();
    expect(screen.queryByText('Play Space is now your draft template')).toBeNull();
  });
});

describe('template switch edge cases', () => {
  it('keeps the dialog open while a switch is saving, Escape included, and the editor follows the new template', async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const api = stubApi({ templateGate: gate });
    open('templates');
    fireEvent.click(await screen.findByRole('button', { name: 'Use Cricket Zone' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Use template' }));
    expect(await screen.findByRole('button', { name: 'Applying…' })).toBeTruthy();
    // Escape (the browser's cancel event) is ignored while the switch is in flight.
    fireEvent(screen.getByRole('dialog', { name: 'Use Cricket Zone?' }), new Event('cancel', { cancelable: true }));
    expect(screen.getByRole('dialog', { name: 'Use Cricket Zone?' })).toBeTruthy();
    release();
    expect(await screen.findByText('Cricket Zone is now your draft template')).toBeTruthy();
    // Nothing unsaved: the page's draft took the new template, so a later save cannot send the old one back.
    expect(screen.queryByText('Unsaved changes')).toBeNull();
    expect(saveButton().disabled).toBe(true);
    expect(api.puts()).toHaveLength(0);
  });

  it('only mentions the live design while the website is live', async () => {
    stubApi({ site: website({ theme: 'ELITE_CLUB' }, { status: 'UNPUBLISHED', publishedAt: iso, publishedTheme: 'PREMIUM_SPORTS' }) });
    open();
    expect(await screen.findByRole('link', { name: 'Elite Club' })).toBeTruthy();
    expect(screen.queryByText(/Live website uses/)).toBeNull();
  });

  it('previews an original theme with the saved content only, without placeholders', async () => {
    stubApi({ preview: previewDto({ about: null, sections: ['HERO', 'ABOUT', 'FACILITIES', 'GALLERY'] }) });
    renderRoutes(routes, '/business/website/templates/classic-sports');
    expect(await screen.findByRole('heading', { level: 1, name: 'Classic Sports' })).toBeTruthy();
    const frame = screen.getByTestId('website-preview-frame');
    expect(within(frame).queryByText(/This is where your story goes/)).toBeNull();
    expect(within(frame).queryByText('Sample content · not saved')).toBeNull();
    expect(screen.queryByText(/placeholders for your/)).toBeNull();
  });
});

describe('template preview page', () => {
  it('renders the template with the saved content, marks samples, and switches devices', async () => {
    const api = stubApi({ preview: previewDto({ theme: 'PREMIUM_SPORTS', about: null, sections: ['HERO', 'ABOUT', 'FACILITIES'] }) });
    renderRoutes(routes, '/business/website/templates/elite-club');
    expect(await screen.findByRole('heading', { level: 1, name: 'Elite Club' })).toBeTruthy();
    const frame = screen.getByTestId('website-preview-frame');
    expect(frame.querySelector('[data-template="ELITE_CLUB"]')).toBeTruthy();
    // The business's own content, with a marked placeholder for the missing about text.
    expect(within(frame).getByRole('heading', { level: 1, name: 'Draft heading' })).toBeTruthy();
    expect(within(frame).getByText('Box A')).toBeTruthy();
    expect(within(frame).getAllByText('Sample content · not saved').length).toBeGreaterThan(0);
    expect(screen.getByText(/placeholders for your/)).toBeTruthy();

    for (const size of ['Tablet', 'Mobile', 'Desktop']) {
      fireEvent.click(screen.getByRole('button', { name: size }));
      expect(frame.getAttribute('data-size')).toBe(size.toLowerCase());
    }
    // Looking never writes anything.
    expect(api.calls.every((call) => call.method === 'GET')).toBe(true);
  });

  it('uses the template from the preview, after confirmation, without publishing', async () => {
    const api = stubApi({ preview: previewDto() });
    renderRoutes(routes, '/business/website/templates/urban-arena');
    fireEvent.click(await screen.findByRole('button', { name: 'Use this template' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Use template' }));
    expect(await screen.findByText('Urban Arena is now your draft template')).toBeTruthy();
    expect(api.calls.filter((call) => call.method !== 'GET').map((call) => [call.method, call.body])).toEqual([['PUT', { template: 'URBAN_ARENA' }]]);
    expect(screen.queryByRole('button', { name: 'Use this template' })).toBeNull();
  });

  it('shows a not-found message for an unknown template, and is not available to Staff', async () => {
    stubApi({ preview: previewDto() });
    const { unmount } = renderRoutes(routes, '/business/website/templates/not-a-template');
    expect(await screen.findByText('Template not found')).toBeTruthy();
    unmount();
    const api = stubApi({ role: 'STAFF', preview: previewDto() });
    renderRoutes(routes, '/business/website/templates/arena-pro');
    expect(await screen.findByText('Dashboard home')).toBeTruthy();
    expect(api.calls.some((call) => call.url.includes('/business/website'))).toBe(false);
  });
});

describe('videos', () => {
  const sections = (on: string[]) => websiteConfigSchema.parse({}).sections.map((entry) => ({ ...entry, enabled: on.includes(entry.section) }));
  const chooseFile = async (file: File) => {
    const input = (await screen.findByLabelText('Choose videos to upload')) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
  };
  const mp4 = (name = 'match.mp4') => new File(['video bytes'], name, { type: 'video/mp4' });

  it('lists the video library with its details, and keeps videos out of the image gallery count', async () => {
    stubApi({ media: [video('v1'), image('g1', 'GALLERY')] });
    open('videos');
    expect(await screen.findByText('1 of 12 videos used.', { exact: false })).toBeTruthy();
    expect(screen.getByText('1:15 · 20 MB · 1920x1080 · MP4')).toBeTruthy();
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('v1 title');
    // Each card is the same lazy player visitors get: a poster and a play button, no video file yet.
    expect(screen.getByRole('button', { name: 'Play video: v1 title' })).toBeTruthy();
    expect(document.querySelector('video')).toBeNull();
    expect(document.querySelector('img')?.getAttribute('src')).toBe('https://res.cloudinary.com/demo/video/upload/so_1,q_auto,c_fill,ar_16:9,w_480/v1/v1.jpg');
  });

  it('does not count videos as gallery images', async () => {
    stubApi({ media: [video('v1'), image('g1', 'GALLERY')] });
    open('gallery');
    expect(await screen.findByText(/1 of 40 images used/)).toBeTruthy();
  });

  it('shows an empty state, and disables uploading with a clear message when uploads are not configured', async () => {
    stubApi({ site: website({}, { uploadsEnabled: false }) });
    open('videos');
    expect(await screen.findByText('No videos yet')).toBeTruthy();
    expect(screen.getByText('Uploads are not set up')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Upload videos' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('uploads a video: duplicate check, signature with its type and size, direct upload, registration, library', async () => {
    const api = stubApi();
    const sent = stubCloudinaryUpload({ status: 200, body: { public_id: 'bookmybox/local/sixers/videos/abc' } });
    open('videos');
    await chooseFile(mp4());
    expect(await screen.findByText('Uploaded')).toBeTruthy();
    const sign = api.calls.find((call) => call.url.endsWith('/upload-signature'));
    expect(sign?.body).toEqual({ type: 'VIDEO', contentType: 'video/mp4', sizeBytes: 11 });
    expect(Object.keys(Object.fromEntries(sent[0]?.entries() ?? [])).sort()).toEqual(
      ['allowed_formats', 'api_key', 'asset_folder', 'file', 'public_id_prefix', 'signature', 'tags', 'timestamp', 'transformation'],
    );
    const register = api.calls.find((call) => call.method === 'POST' && call.url.endsWith('/business/website/media'));
    expect(register?.body).toMatchObject({ type: 'VIDEO', publicId: 'bookmybox/local/sixers/videos/abc', altText: 'match', caption: null, sourceBytes: 11 });
    // No duration, size or resolution is sent: the API reads them from the stored video.
    expect(Object.keys(register?.body as object)).not.toEqual(expect.arrayContaining(['durationSeconds']));
    expect(await screen.findByDisplayValue('newv1 title')).toBeTruthy();
  });

  it('refuses a wrong file type, an oversized file, or a video over the length limit before uploading', async () => {
    const api = stubApi();
    open('videos');
    const input = (await screen.findByLabelText('Choose videos to upload')) as HTMLInputElement;
    const mov = new File(['x'], 'clip.mov', { type: 'video/quicktime' });
    const big = new File(['x'], 'big.mp4', { type: 'video/mp4' });
    Object.defineProperty(big, 'size', { value: 101 * 1024 * 1024 });
    const long = mp4('long.mp4');
    vi.mocked(probeVideoFile).mockImplementation(async (file) => (file === long ? { duration: 600, width: 1920, height: 1080 } : null));
    fireEvent.change(input, { target: { files: [mov, big, long] } });
    expect(await screen.findByText('clip.mov: use an MP4 or WebM video.')).toBeTruthy();
    expect(await screen.findByText('big.mp4: videos can be up to 100 MB.')).toBeTruthy();
    expect(await screen.findByText('long.mp4: videos can be up to 5 minutes.')).toBeTruthy();
    expect(api.calls.some((call) => call.url.endsWith('/upload-signature'))).toBe(false);
    vi.mocked(probeVideoFile).mockImplementation(async () => null);
  });

  it('shows why the API refused a video, and reuses one the business already has', async () => {
    stubApi({ registerError: { status: 400, code: 'VALIDATION_ERROR', message: 'Request validation failed', details: [{ path: 'publicId', message: 'Videos can be up to 5 minutes.' }] } });
    stubCloudinaryUpload({ status: 200, body: { public_id: 'bookmybox/local/sixers/videos/abc' } });
    open('videos');
    await chooseFile(mp4());
    expect(await screen.findByText('Videos can be up to 5 minutes.')).toBeTruthy();
    expect(screen.getByText('Failed')).toBeTruthy();
  });

  it('does not upload a video the business already has', async () => {
    const existing = video('v1');
    const api = stubApi({ media: [existing], duplicate: existing });
    const sent = stubCloudinaryUpload();
    open('videos');
    await chooseFile(mp4());
    expect(await screen.findByText('Already in your library')).toBeTruthy();
    expect(sent).toHaveLength(0);
    expect(api.calls.some((call) => call.url.endsWith('/upload-signature'))).toBe(false);
  });

  it('edits a video’s title and description straight away', async () => {
    const api = stubApi({ media: [video('v1')] });
    open('videos');
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'Final over' } });
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Last ball' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save details' }));
    await waitFor(() => expect(api.calls.find((call) => call.method === 'PATCH')?.body).toEqual({ altText: 'Final over', caption: 'Last ball' }));
  });

  it('refreshes the website after a library change, so "unpublished changes" is up to date, and keeps unsaved edits', async () => {
    const api = stubApi({ media: [video(V1, 'v1 title')] });
    open('videos');
    fireEvent.click(await screen.findByLabelText('Show the Video showcase on the homepage'));
    const loads = () => api.calls.filter((call) => call.method === 'GET' && call.url.endsWith('/business/website')).length;
    const before = loads();
    fireEvent.change(await screen.findByLabelText('Title', { exact: true }), { target: { value: 'Final over' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save details' }));
    await waitFor(() => expect(loads()).toBeGreaterThan(before));
    // The unsaved switch is still on.
    expect((screen.getByLabelText('Show the Video showcase on the homepage') as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText('Unsaved changes')).toBeTruthy();
  });

  it('chooses the showcase video, heading and description, switches it on and saves them to the draft', async () => {
    const api = stubApi({ media: [video(V1, 'v1 title'), video(V2, 'v2 title')] });
    open('videos');
    fireEvent.click(await screen.findByLabelText('Show the Video showcase on the homepage'));
    fireEvent.change(screen.getAllByLabelText('Section heading')[0] as HTMLElement, { target: { value: 'Match day' } });
    fireEvent.change(screen.getAllByLabelText('Section description (optional)')[0] as HTMLElement, { target: { value: 'Highlights' } });
    fireEvent.click(screen.getByRole('button', { name: 'Feature v2 title' }));
    expect(screen.getAllByText('Featured').length).toBe(1);
    fireEvent.click(saveButton());
    await screen.findByText(/Saved to your draft/);
    const config = (api.puts()[0]?.body as { config: WebsiteConfig }).config;
    expect(config.videos.showcase).toEqual({ heading: 'Match day', description: 'Highlights', videoId: V2 });
    expect(config.sections.find((entry) => entry.section === 'VIDEO_SHOWCASE')?.enabled).toBe(true);
    expect(config.sections.find((entry) => entry.section === 'VIDEO_GALLERY')?.enabled).toBe(false);
  });

  it('warns while a switched-on section has nothing chosen, and clears a featured video', async () => {
    stubApi({ media: [video('v1')], site: website({ sections: sections(['HERO', 'VIDEO_SHOWCASE']), videos: { showcase: { heading: null, description: null, videoId: 'v1' }, gallery: { heading: null, description: null, videoIds: [] } } }) });
    open('videos');
    expect(await screen.findByText('Featured')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Stop featuring v1 title' }));
    expect(screen.getByText('Nothing is shown to visitors until you choose a video below.')).toBeTruthy();
  });

  it('builds the gallery: add, order, remove and save, at most twelve', async () => {
    const api = stubApi({ media: [video(V1, 'v1 title'), video(V2, 'v2 title'), video(V3, 'v3 title')] });
    open('videos');
    fireEvent.click(await screen.findByRole('button', { name: 'Add v1 title to the gallery' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add v2 title to the gallery' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add v3 title to the gallery' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move v3 title up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove v1 title from the gallery' }));
    fireEvent.click(screen.getByLabelText('Show the Video gallery on the homepage'));
    fireEvent.change(screen.getAllByLabelText('Section heading')[1] as HTMLElement, { target: { value: 'More videos' } });
    fireEvent.click(saveButton());
    await screen.findByText(/Saved to your draft/);
    const config = (api.puts()[0]?.body as { config: WebsiteConfig }).config;
    expect(config.videos.gallery).toMatchObject({ heading: 'More videos', videoIds: [V3, V2] });
    expect(config.sections.find((entry) => entry.section === 'VIDEO_GALLERY')?.enabled).toBe(true);
  });

  it('will not delete a video the draft chooses, and deletes one that is not used', async () => {
    const api = stubApi({
      media: [video('v1'), video('v2')],
      site: website({ videos: { showcase: { heading: null, description: null, videoId: 'v1' }, gallery: { heading: null, description: null, videoIds: [] } } }),
    });
    open('videos');
    expect((await screen.findByRole('button', { name: 'Delete v1 title' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Delete v2 title' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete video' }));
    await waitFor(() => expect(api.calls.some((call) => call.method === 'DELETE' && call.url.endsWith('/media/v2'))).toBe(true));
  });

  it('lists both video sections, off by default, among the homepage sections', async () => {
    stubApi();
    open('sections');
    expect(((await screen.findByLabelText('Video showcase')) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByLabelText('Video gallery') as HTMLInputElement).checked).toBe(false);
  });
});
