import { useEffect, useState, type RefObject } from 'react';

export interface HorizontalOverflow {
  /** Content is hidden to the left (user has scrolled). */
  start: boolean;
  /** Content is hidden to the right. */
  end: boolean;
}

const TOLERANCE_PX = 1;

export function getHorizontalOverflow(metrics: {
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
}): HorizontalOverflow {
  const maxScrollLeft = metrics.scrollWidth - metrics.clientWidth;
  return {
    start: metrics.scrollLeft > TOLERANCE_PX,
    end: maxScrollLeft - metrics.scrollLeft > TOLERANCE_PX,
  };
}

/** Tracks whether a horizontally scrollable element has hidden content on either side. */
export function useHorizontalOverflow(ref: RefObject<HTMLElement | null>): HorizontalOverflow {
  const [overflow, setOverflow] = useState<HorizontalOverflow>({ start: false, end: false });

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const update = () => {
      const next = getHorizontalOverflow(element);
      setOverflow((previous) => (previous.start === next.start && previous.end === next.end ? previous : next));
    };

    update();
    element.addEventListener('scroll', update, { passive: true });

    let resizeObserver: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(update);
      resizeObserver.observe(element);
      if (element.firstElementChild) resizeObserver.observe(element.firstElementChild);
    }

    return () => {
      element.removeEventListener('scroll', update);
      resizeObserver?.disconnect();
    };
  }, [ref]);

  return overflow;
}
