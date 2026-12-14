import { describe, expect, it } from 'vitest';
import { getRouteTitle } from './route-title';

describe('getRouteTitle', () => {
  it('returns the deepest route title', () => {
    expect(getRouteTitle([{ handle: { title: 'Root' } }, { handle: { title: 'Page not found' } }])).toBe(
      'Page not found',
    );
  });

  it('skips matches without a valid handle', () => {
    expect(getRouteTitle([{ handle: { title: 'Bookings' } }, { handle: undefined }, { handle: { title: 1 } }])).toBe(
      'Bookings',
    );
  });

  it('returns undefined when no route declares a title', () => {
    expect(getRouteTitle([{ handle: null }])).toBeUndefined();
    expect(getRouteTitle([])).toBeUndefined();
  });
});
