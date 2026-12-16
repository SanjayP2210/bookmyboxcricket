import { useSyncExternalStore } from 'react';

const WORKER_URL = '/sw.js';
/** An installed app can stay open for days: look for a new version when it has been this long. */
const CHECK_INTERVAL_MS = 60 * 60_000;
/** Reload anyway if the new version has not taken over by then. */
const TAKEOVER_TIMEOUT_MS = 5_000;

/**
 * - `none`: this is the latest version, as far as is known.
 * - `available`: a new version is downloaded and waits for the user.
 * - `applied_elsewhere`: another tab switched to the new version. This one still runs the old one and needs a refresh.
 */
export type AppUpdateState = 'none' | 'available' | 'applied_elsewhere';

/**
 * Registers the service worker and watches for new versions. A page is only ever reloaded from `apply`, i.e. when the
 * user asks for it in that very tab: a reload anywhere else could throw away a booking or payment being entered.
 */
export function createAppUpdateWatcher(container: ServiceWorkerContainer, reload: () => void) {
  let state: AppUpdateState = 'none';
  let registration: ServiceWorkerRegistration | null = null;
  let applying = false;
  let lastCheck = Date.now();
  const listeners = new Set<() => void>();

  const setState = (next: AppUpdateState) => {
    state = next;
    for (const listener of listeners) listener();
  };

  // Without a controller this is the first visit: the worker is new, but the page is not outdated.
  const watch = (worker: ServiceWorker | null) => {
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed' && container.controller) setState('available');
    });
  };

  async function start(): Promise<void> {
    const wasControlled = container.controller !== null;
    container.addEventListener('controllerchange', () => {
      if (applying) reload();
      else if (wasControlled) setState('applied_elsewhere');
    });

    registration = await container.register(WORKER_URL, { scope: '/', updateViaCache: 'none' });
    if (registration.waiting && container.controller) setState('available');
    watch(registration.installing);
    registration.addEventListener('updatefound', () => watch(registration?.installing ?? null));
  }

  /** Asks the server for a new version, at most once per interval. Being offline is not an error. */
  function checkForUpdate(): void {
    if (!registration || Date.now() - lastCheck < CHECK_INTERVAL_MS) return;
    lastCheck = Date.now();
    registration.update().catch(() => undefined);
  }

  /** Switches this tab to the new version. */
  function apply(): void {
    const waiting = registration?.waiting;
    if (!waiting) {
      reload();
      return;
    }
    applying = true;
    waiting.postMessage({ type: 'SKIP_WAITING' });
    setTimeout(reload, TAKEOVER_TIMEOUT_MS);
  }

  return {
    start,
    checkForUpdate,
    apply,
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

type AppUpdateWatcher = ReturnType<typeof createAppUpdateWatcher>;

let watcher: AppUpdateWatcher | null = null;

/** Turns on offline loading and update notices. Only in builds: during development files change all the time. */
export function startAppUpdates(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const current = createAppUpdateWatcher(navigator.serviceWorker, () => window.location.reload());
  watcher = current;
  // The app works without its service worker, e.g. where the browser blocks it.
  current.start().catch((error: unknown) => console.warn('The service worker could not be registered', error));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') current.checkForUpdate();
  });
  setInterval(current.checkForUpdate, CHECK_INTERVAL_MS);
}

const subscribe = (listener: () => void) => watcher?.subscribe(listener) ?? (() => undefined);
const getState = (): AppUpdateState => watcher?.getState() ?? 'none';

export function useAppUpdate(): { state: AppUpdateState; apply: () => void } {
  const state = useSyncExternalStore(subscribe, getState);
  return { state, apply: () => watcher?.apply() };
}
