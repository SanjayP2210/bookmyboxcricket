import { useEffect, type RefObject } from 'react';

/** Less than this is a browser toolbar sliding in or out, not a keyboard. */
const MIN_KEYBOARD_HEIGHT_PX = 100;

/**
 * Keeps a fixed overlay clear of the on-screen keyboard, which covers the page without resizing it (`dvh` does not
 * change). While the keyboard is open, sets `--covered-top` and `--covered-bottom` on the element: the parts of the
 * screen that cannot be seen.
 */
export function useVisibleArea(ref: RefObject<HTMLElement | null>, active: boolean): void {
  useEffect(() => {
    const element = ref.current;
    const viewport = window.visualViewport;
    if (!active || !element || !viewport) return;

    const clear = () => {
      element.style.removeProperty('--covered-top');
      element.style.removeProperty('--covered-bottom');
    };
    const update = () => {
      // Zoomed in by hand: the user decides what to look at.
      const isZoomed = viewport.scale > 1.01;
      if (isZoomed || window.innerHeight - viewport.height < MIN_KEYBOARD_HEIGHT_PX) return clear();
      element.style.setProperty('--covered-top', `${Math.max(0, viewport.offsetTop)}px`);
      element.style.setProperty(
        '--covered-bottom',
        `${Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)}px`,
      );
    };
    const onResize = () => {
      update();
      // The overlay just got shorter: keep the field being typed in on screen.
      const focused = document.activeElement;
      if (focused && focused !== element && element.contains(focused)) focused.scrollIntoView({ block: 'nearest' });
    };

    update();
    viewport.addEventListener('resize', onResize);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', onResize);
      viewport.removeEventListener('scroll', update);
      clear();
    };
  }, [ref, active]);
}
