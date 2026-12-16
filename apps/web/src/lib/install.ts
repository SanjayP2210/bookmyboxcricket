import { useSyncExternalStore } from 'react';

/** Fired by Chromium browsers when the app can be installed. Not in TypeScript's DOM types: it is not a standard. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function isInstallPrompt(event: Event): event is BeforeInstallPromptEvent {
  return 'prompt' in event && typeof event.prompt === 'function';
}

/**
 * - `unavailable`: the browser offers no installation here: it cannot, or the app is already installed.
 * - `available`: `install()` opens the browser's own installation dialog.
 * - `prompting`: that dialog is open.
 * - `dismissed`: the user declined. The browser decides when it can be offered again.
 * - `installing`: the user accepted, and the browser has not confirmed yet.
 * - `installed`: the browser confirmed the installation, just now.
 * - `standalone`: this is the installed app itself.
 */
export type InstallState = 'unavailable' | 'available' | 'prompting' | 'dismissed' | 'installing' | 'installed' | 'standalone';

type InstallWindow = Pick<Window, 'addEventListener' | 'matchMedia'> & { navigator: Navigator };

/** Follows whether the app can be installed, from the browser's own events only: nothing is guessed or stored. */
export function createInstallTracker(win: InstallWindow) {
  const standaloneQuery = win.matchMedia('(display-mode: standalone)');
  // `navigator.standalone` is how iPhones and iPads tell.
  const isStandalone = () => standaloneQuery.matches || ('standalone' in win.navigator && win.navigator.standalone === true);

  let state: InstallState = isStandalone() ? 'standalone' : 'unavailable';
  let promptEvent: BeforeInstallPromptEvent | null = null;
  const listeners = new Set<() => void>();
  const setState = (next: InstallState) => {
    state = next;
    for (const listener of listeners) listener();
  };

  win.addEventListener('beforeinstallprompt', (event) => {
    if (!isInstallPrompt(event)) return;
    // Keeps the browser from showing its own banner: installing is offered in one place, when the user looks for it.
    event.preventDefault();
    promptEvent = event;
    if (state !== 'standalone') setState('available');
  });
  win.addEventListener('appinstalled', () => {
    promptEvent = null;
    if (state !== 'standalone') setState('installed');
  });
  // Installing from a desktop browser can turn this very page into the app's window.
  standaloneQuery.addEventListener('change', () => {
    if (isStandalone()) setState('standalone');
  });

  /** Opens the browser's installation dialog. Each event allows that once. */
  async function install(): Promise<void> {
    const event = promptEvent;
    if (!event) return;
    promptEvent = null;
    setState('prompting');
    let next: InstallState = 'unavailable';
    try {
      next = (await event.prompt()).outcome === 'accepted' ? 'installing' : 'dismissed';
    } catch {
      // The browser refused to show it.
    }
    // It may have reported something newer meanwhile: installed, or ready to ask again.
    if (state === 'prompting') setState(next);
  }

  return {
    install,
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

let tracker: ReturnType<typeof createInstallTracker> | null = null;

/** Must run before the app renders: the browser announces that it can install only once, early on. */
export function startInstallTracking(): void {
  tracker = createInstallTracker(window);
}

const subscribe = (listener: () => void) => tracker?.subscribe(listener) ?? (() => undefined);
const getState = (): InstallState => tracker?.getState() ?? 'unavailable';

export function useInstall(): { state: InstallState; install: () => void } {
  const state = useSyncExternalStore(subscribe, getState);
  return { state, install: () => void tracker?.install() };
}

export type IosBrowser = 'safari' | 'other';

/** The browser on an iPhone or iPad, where only the user can add the app, from the Share menu. Null elsewhere. */
export function detectIosBrowser({ userAgent, platform, maxTouchPoints }: Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'>): IosBrowser | null {
  // iPads present themselves as Macs, which have no touch screen.
  const isIos = /iPhone|iPad|iPod/.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1);
  if (!isIos) return null;
  // Safari names its version. Chrome, Firefox, Edge, Opera and the browsers inside other apps add a name or leave it out.
  const isSafari = /Version\/[\d.]+.*Safari/.test(userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA|DuckDuckGo|Brave/.test(userAgent);
  return isSafari ? 'safari' : 'other';
}
