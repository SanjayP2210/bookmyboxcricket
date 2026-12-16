import { useEffect } from 'react';

/** Overlays holding the lock now. They can be nested and close in any order, so only the last one restores the page. */
let lockCount = 0;
let originalOverflow = '';

/** Prevents the page behind an overlay from scrolling while `locked` is true. */
export function useBodyScrollLock(locked: boolean): void {
  useEffect(() => {
    if (!locked) return;
    const { style } = document.body;
    if (lockCount === 0) {
      originalOverflow = style.overflow;
      style.overflow = 'hidden';
    }
    lockCount += 1;
    return () => {
      lockCount -= 1;
      if (lockCount === 0) style.overflow = originalOverflow;
    };
  }, [locked]);
}
