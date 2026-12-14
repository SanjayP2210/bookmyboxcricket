import { describe, expect, it } from 'vitest';
import { getHorizontalOverflow } from './use-horizontal-overflow';

describe('getHorizontalOverflow', () => {
  it('reports no overflow when content fits', () => {
    expect(getHorizontalOverflow({ scrollLeft: 0, scrollWidth: 300, clientWidth: 300 })).toEqual({
      start: false,
      end: false,
    });
  });

  it('reports hidden content to the right at the start', () => {
    expect(getHorizontalOverflow({ scrollLeft: 0, scrollWidth: 800, clientWidth: 360 })).toEqual({
      start: false,
      end: true,
    });
  });

  it('reports hidden content on both sides mid-scroll', () => {
    expect(getHorizontalOverflow({ scrollLeft: 200, scrollWidth: 800, clientWidth: 360 })).toEqual({
      start: true,
      end: true,
    });
  });

  it('treats sub-pixel remainders at the end as fully scrolled', () => {
    expect(getHorizontalOverflow({ scrollLeft: 439.5, scrollWidth: 800, clientWidth: 360 })).toEqual({
      start: true,
      end: false,
    });
  });
});
