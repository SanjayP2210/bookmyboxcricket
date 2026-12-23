import { afterEach, describe, expect, it, vi } from 'vitest';
import { destroyCloudinaryAsset, fetchCloudinaryAsset, signCloudinaryParams } from './cloudinary.client.js';

const CONFIG = { cloudName: 'demo-cloud', apiKey: '123456', apiSecret: 'super-secret-value' };

function stubFetch(body: unknown, status = 200) {
  const fetchMock = vi.fn(async (_url: string) => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe('fetchCloudinaryAsset', () => {
  it('reads an image from the image resource endpoint, with tags when present and none when Cloudinary omits them', async () => {
    const fetchMock = stubFetch({ public_id: 'bookmybox/test/x/images/a', resource_type: 'image', format: 'JPG', bytes: 10, width: 4, height: 3, secure_url: 'https://res.cloudinary.com/demo-cloud/image/upload/v1/a.jpg', tags: ['bmb-tenant-1', 7] });
    const asset = await fetchCloudinaryAsset(CONFIG, 'bookmybox/test/x/images/a');
    expect(asset).toMatchObject({ format: 'jpg', tags: ['bmb-tenant-1'], duration: null, bytes: 10 });
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.cloudinary.com/v1_1/demo-cloud/resources/image/upload/bookmybox/test/x/images/a');

    stubFetch({ public_id: 'a', resource_type: 'image', format: 'png', bytes: 1, secure_url: 'https://res.cloudinary.com/x/image/upload/a.png' });
    expect((await fetchCloudinaryAsset(CONFIG, 'a'))?.tags).toEqual([]);
  });

  it('asks for media metadata for a video, which is where its duration comes from', async () => {
    const fetchMock = stubFetch({ public_id: 'bookmybox/test/x/videos/v', resource_type: 'video', format: 'mp4', bytes: 99, width: 1920, height: 1080, duration: 48.5, secure_url: 'https://res.cloudinary.com/demo-cloud/video/upload/v1/v.mp4' });
    const asset = await fetchCloudinaryAsset(CONFIG, 'bookmybox/test/x/videos/v', 'video');
    expect(asset?.duration).toBe(48.5);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.cloudinary.com/v1_1/demo-cloud/resources/video/upload/bookmybox/test/x/videos/v?media_metadata=true');
  });

  it('returns null for an unknown asset and a 503 when Cloudinary fails', async () => {
    stubFetch({}, 404);
    expect(await fetchCloudinaryAsset(CONFIG, 'missing')).toBeNull();
    stubFetch({}, 500);
    await expect(fetchCloudinaryAsset(CONFIG, 'x')).rejects.toMatchObject({ statusCode: 503 });
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('network'))));
    await expect(fetchCloudinaryAsset(CONFIG, 'x')).rejects.toMatchObject({ statusCode: 503 });
  });
});

describe('destroyCloudinaryAsset', () => {
  it('deletes through the endpoint of the asset’s resource type and never throws', async () => {
    const fetchMock = stubFetch({ result: 'ok' });
    await destroyCloudinaryAsset(CONFIG, 'a/b');
    // The signed form asks the CDN to stop serving the file too.
    const sent = (fetchMock.mock.calls[0] as unknown as [string, { body: URLSearchParams }])[1].body;
    expect(sent.get('invalidate')).toBe('true');
    expect(sent.get('public_id')).toBe('a/b');
    expect(sent.get('signature')).toBe(signCloudinaryParams({ invalidate: 'true', public_id: 'a/b', timestamp: Number(sent.get('timestamp')) }, CONFIG.apiSecret));
    expect(JSON.stringify([...sent.entries()])).not.toContain(CONFIG.apiSecret);
    await destroyCloudinaryAsset(CONFIG, 'a/v', 'video');
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      'https://api.cloudinary.com/v1_1/demo-cloud/image/destroy',
      'https://api.cloudinary.com/v1_1/demo-cloud/video/destroy',
    ]);
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('network'))));
    await expect(destroyCloudinaryAsset(CONFIG, 'a/b')).resolves.toBeUndefined();
  });
});
