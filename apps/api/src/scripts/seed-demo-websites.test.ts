import type { PublicWebsiteDto } from '@bookmyboxcricket/shared';
import { describe, expect, it } from 'vitest';
import { expectData, expectError, TestAgent, useTestApp } from '../test/helpers.js';
import { assertLocalDatabase, seedDemoWebsites } from './seed-demo-websites.js';

const { baseUrl } = useTestApp();

describe('demo website seed', () => {
  it('only accepts a local database', () => {
    expect(assertLocalDatabase('mongodb://127.0.0.1:27017/x')).toBeTruthy();
    expect(assertLocalDatabase('mongodb://localhost/x')).toBeTruthy();
    expect(() => assertLocalDatabase(undefined)).toThrow();
    expect(() => assertLocalDatabase('mongodb+srv://u:p@cluster0.mongodb.net/prod')).toThrow(/localhost/);
    expect(() => assertLocalDatabase('mongodb://prod.example.com/x')).toThrow(/localhost/);
    expect(() => assertLocalDatabase('mongodb://localhost@evil.example.com/x')).toThrow(/localhost/);
  });

  it('creates different published websites, plus one that is not public, and is repeatable', async () => {
    expect(await seedDemoWebsites()).toHaveLength(4);
    expect(await seedDemoWebsites()).toHaveLength(0);
    const agent = new TestAgent(baseUrl);
    const get = (slug: string) => agent.request<PublicWebsiteDto>('GET', `/public/websites/${slug}`);
    const boundary = expectData(await get('boundarybox'));
    const owl = expectData(await get('night-owl-arena'));
    expect(boundary).toMatchObject({ businessName: 'Boundarybox', theme: 'MODERN_SPORTS' });
    expect(boundary.facilities.map((f) => f.name)).toEqual(['Box A', 'Box B']);
    expect(boundary.gallery).toHaveLength(2);
    expect(boundary.sections).toContain('BOOK_NOW');
    expect(owl).toMatchObject({ businessName: 'Night Owl Arena', theme: 'PREMIUM_SPORTS', bookingUrl: null });
    expect(owl.sections).not.toContain('BOOK_NOW');
    expect(expectData(await get('classic-greens')).facilities).toEqual([]);
    expectError(await get('unpublished-demo'), 404, 'NOT_FOUND');
  });
});
