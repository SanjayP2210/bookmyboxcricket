import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useVisibleArea } from './use-visible-area';

/** A screen of which only `height` pixels, from `offsetTop`, can be seen. */
function stubViewport(height: number, offsetTop = 0, scale = 1) {
  const viewport = Object.assign(new EventTarget(), { height, offsetTop, scale });
  vi.stubGlobal('visualViewport', viewport);
  return viewport;
}

const coveredBy = (element: HTMLElement) => ['--covered-top', '--covered-bottom'].map((name) => element.style.getPropertyValue(name));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useVisibleArea', () => {
  it('keeps an overlay clear of the on-screen keyboard while it is open', () => {
    const viewport = stubViewport(window.innerHeight);
    const element = document.createElement('div');
    const { unmount } = renderHook(() => useVisibleArea({ current: element }, true));
    expect(coveredBy(element)).toEqual(['', '']);

    Object.assign(viewport, { height: window.innerHeight - 300, offsetTop: 40 });
    viewport.dispatchEvent(new Event('resize'));
    expect(coveredBy(element)).toEqual(['40px', '260px']);

    Object.assign(viewport, { height: window.innerHeight, offsetTop: 0 });
    viewport.dispatchEvent(new Event('resize'));
    expect(coveredBy(element)).toEqual(['', '']);

    Object.assign(viewport, { height: window.innerHeight - 300 });
    viewport.dispatchEvent(new Event('resize'));
    unmount();
    expect(coveredBy(element)).toEqual(['', '']);
  });

  it('ignores browser toolbars and zooming in by hand', () => {
    const element = document.createElement('div');
    stubViewport(window.innerHeight - 60);
    renderHook(() => useVisibleArea({ current: element }, true));
    expect(coveredBy(element)).toEqual(['', '']);

    stubViewport(window.innerHeight / 2, 0, 2);
    renderHook(() => useVisibleArea({ current: element }, true));
    expect(coveredBy(element)).toEqual(['', '']);
  });
});
