import { describe, expect, it, vi } from 'vitest';
import { createInstallTracker, detectIosBrowser } from './install';

/** A browser window that can announce an installation, and whose display mode the test sets. */
function fakeWindow({ standalone = false, iosStandalone }: { standalone?: boolean; iosStandalone?: boolean } = {}) {
  const win = new EventTarget();
  const query = Object.assign(new EventTarget(), { matches: standalone });
  const navigator = iosStandalone === undefined ? {} : { standalone: iosStandalone };
  return {
    query,
    win: Object.assign(win, { matchMedia: () => query, navigator }) as unknown as Window,
    announce(prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>) {
      const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: vi.fn(prompt) });
      win.dispatchEvent(event);
      return event;
    },
  };
}

const accepted = async () => ({ outcome: 'accepted' as const });
const dismissed = async () => ({ outcome: 'dismissed' as const });

describe('installing the app', () => {
  it('is unavailable until the browser announces it, and then does not let the browser show its own banner', () => {
    const { win, announce } = fakeWindow();
    const tracker = createInstallTracker(win);
    expect(tracker.getState()).toBe('unavailable');
    const changed = vi.fn();
    tracker.subscribe(changed);
    const event = announce(accepted);
    expect(tracker.getState()).toBe('available');
    expect(changed).toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(true);
    expect(event.prompt).not.toHaveBeenCalled();
  });

  it('does nothing when asked to install without an announcement', async () => {
    const tracker = createInstallTracker(fakeWindow().win);
    await tracker.install();
    expect(tracker.getState()).toBe('unavailable');
  });

  it('says installed only when the browser confirms it, not when the user accepts', async () => {
    const { win, announce } = fakeWindow();
    const tracker = createInstallTracker(win);
    const event = announce(accepted);
    const installing = tracker.install();
    expect(tracker.getState()).toBe('prompting');
    await installing;
    expect(tracker.getState()).toBe('installing');
    win.dispatchEvent(new Event('appinstalled'));
    expect(tracker.getState()).toBe('installed');
    await tracker.install();
    expect(event.prompt).toHaveBeenCalledTimes(1);
  });

  it('asks once per announcement: after a refusal it waits for the browser to offer it again', async () => {
    const { win, announce } = fakeWindow();
    const tracker = createInstallTracker(win);
    const event = announce(dismissed);
    await tracker.install();
    expect(tracker.getState()).toBe('dismissed');
    await tracker.install();
    expect(event.prompt).toHaveBeenCalledTimes(1);
    announce(accepted);
    expect(tracker.getState()).toBe('available');
  });

  it('offers nothing when the browser refuses to show its dialog', async () => {
    const { win, announce } = fakeWindow();
    const tracker = createInstallTracker(win);
    announce(() => Promise.reject(new Error('NotAllowedError')));
    await tracker.install();
    expect(tracker.getState()).toBe('unavailable');
  });

  it('knows the installed app, on Android and desktop and on an iPhone', () => {
    for (const options of [{ standalone: true }, { iosStandalone: true }]) {
      const { win, announce } = fakeWindow(options);
      const tracker = createInstallTracker(win);
      expect(tracker.getState()).toBe('standalone');
      announce(accepted);
      expect(tracker.getState()).toBe('standalone');
    }
    expect(createInstallTracker(fakeWindow({ iosStandalone: false }).win).getState()).toBe('unavailable');
  });

  it('notices when the page itself becomes the app’s window', () => {
    const { win, query } = fakeWindow();
    const tracker = createInstallTracker(win);
    query.matches = true;
    query.dispatchEvent(new Event('change'));
    expect(tracker.getState()).toBe('standalone');
  });
});

describe('detectIosBrowser', () => {
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
  const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
  it.each([
    ['iPhone Safari', `${IPHONE} Version/18.5 Mobile/15E148 Safari/604.1`, 'iPhone', 5, 'safari'],
    ['iPhone Chrome', `${IPHONE} CriOS/140.0.0.0 Mobile/15E148 Safari/604.1`, 'iPhone', 5, 'other'],
    ['a browser inside another app', `${IPHONE} Mobile/15E148`, 'iPhone', 5, 'other'],
    ['iPad, which says it is a Mac', MAC, 'MacIntel', 5, 'safari'],
    ['Mac Safari', MAC, 'MacIntel', 0, null],
    ['Android Chrome', 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36', 'Linux armv81', 5, null],
    ['Windows Chrome with a touch screen', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36', 'Win32', 10, null],
  ])('%s', (_name, userAgent, platform, maxTouchPoints, expected) => {
    expect(detectIosBrowser({ userAgent, platform, maxTouchPoints })).toBe(expected);
  });
});
