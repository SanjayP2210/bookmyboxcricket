import { describe, expect, it } from 'vitest';
import { getWebsiteMediaFolder, tenantMediaTag } from './media-folders.js';

describe('getWebsiteMediaFolder', () => {
  it('builds assets/<environment>/<website>/<kind> for images and videos in every environment', () => {
    expect(getWebsiteMediaFolder({ environment: 'local', websiteSlug: 'boundarybox', mediaType: 'images' })).toBe('assets/local/boundarybox/images');
    expect(getWebsiteMediaFolder({ environment: 'local', websiteSlug: 'boundarybox', mediaType: 'videos' })).toBe('assets/local/boundarybox/videos');
    expect(getWebsiteMediaFolder({ environment: 'production', websiteSlug: 'boundarybox', mediaType: 'images' })).toBe('assets/production/boundarybox/images');
    expect(getWebsiteMediaFolder({ environment: 'production', websiteSlug: 'another-website', mediaType: 'videos' })).toBe('assets/production/another-website/videos');
    expect(getWebsiteMediaFolder({ environment: 'test', websiteSlug: 'boundarybox', mediaType: 'images' })).toBe('assets/test/boundarybox/images');
    expect(getWebsiteMediaFolder({ environment: 'preview', websiteSlug: 'boundarybox', mediaType: 'images' })).toBe('assets/preview/boundarybox/images');
  });

  it('refuses an unknown or missing environment instead of falling back to production', () => {
    for (const environment of [undefined, 'staging', '', 'PRODUCTION', '../production', 'production/x']) {
      expect(() => getWebsiteMediaFolder({ environment: environment as never, websiteSlug: 'boundarybox', mediaType: 'images' }), String(environment)).toThrow(/not set up/);
    }
  });

  it('refuses anything that is not a canonical website slug, so no path can be smuggled in', () => {
    for (const websiteSlug of [
      '',
      'ab',
      'Boundary Box',
      'BoundaryBox',
      ' boundarybox',
      'boundary_box',
      '../other',
      'boundary/box',
      'boundarybox/..',
      '-boundarybox',
      'boundarybox-',
      'boundary--box',
      'boundary.box',
      'assets',
      'admin',
      'a'.repeat(41),
    ]) {
      expect(() => getWebsiteMediaFolder({ environment: 'local', websiteSlug, mediaType: 'images' }), websiteSlug).toThrow(/valid address/);
    }
  });

  it('refuses an unknown media kind', () => {
    expect(() => getWebsiteMediaFolder({ environment: 'local', websiteSlug: 'boundarybox', mediaType: 'documents' as never })).toThrow(/Unknown media type/);
  });
});

describe('tenantMediaTag', () => {
  it('ties an asset to one business', () => {
    expect(tenantMediaTag('abc123')).toBe('bmb-tenant-abc123');
  });
});
