import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useBodyScrollLock } from './use-body-scroll-lock';

describe('useBodyScrollLock', () => {
  it('locks body scroll while active and restores the previous value', () => {
    document.body.style.overflow = 'auto';
    const { rerender, unmount } = renderHook(({ locked }) => useBodyScrollLock(locked), {
      initialProps: { locked: true },
    });
    expect(document.body.style.overflow).toBe('hidden');

    rerender({ locked: false });
    expect(document.body.style.overflow).toBe('auto');

    rerender({ locked: true });
    unmount();
    expect(document.body.style.overflow).toBe('auto');
  });

  it('does nothing while inactive', () => {
    document.body.style.overflow = '';
    renderHook(() => useBodyScrollLock(false));
    expect(document.body.style.overflow).toBe('');
  });
});
