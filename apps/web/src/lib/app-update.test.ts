import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppUpdateWatcher } from './app-update';

/** A service worker whose state the test changes. */
class FakeWorker extends EventTarget {
  state = 'installing';
  postMessage = vi.fn();
  become(state: string) {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}

class FakeRegistration extends EventTarget {
  installing: FakeWorker | null = null;
  waiting: FakeWorker | null = null;
  update = vi.fn(async () => undefined);
  /** A new version is found, downloaded and left waiting. */
  download() {
    const worker = new FakeWorker();
    this.installing = worker;
    this.dispatchEvent(new Event('updatefound'));
    this.installing = null;
    this.waiting = worker;
    worker.become('installed');
    return worker;
  }
}

class FakeContainer extends EventTarget {
  registration = new FakeRegistration();
  register = vi.fn(async () => this.registration);
  constructor(public controller: FakeWorker | null) {
    super();
  }
  takeOver() {
    this.controller = new FakeWorker();
    this.dispatchEvent(new Event('controllerchange'));
  }
}

async function setUp({ firstVisit = false, waiting = false } = {}) {
  const container = new FakeContainer(firstVisit ? null : new FakeWorker());
  if (waiting) container.registration.waiting = new FakeWorker();
  const reload = vi.fn();
  const watcher = createAppUpdateWatcher(container as unknown as ServiceWorkerContainer, reload);
  await watcher.start();
  return { container, registration: container.registration, reload, watcher };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('app updates', () => {
  it('registers one worker for the whole app and always rechecks its file', async () => {
    const { container } = await setUp();
    expect(container.register).toHaveBeenCalledTimes(1);
    expect(container.register).toHaveBeenCalledWith('/sw.js', { scope: '/', updateViaCache: 'none' });
  });

  it('offers a downloaded version without reloading, and switches only when asked', async () => {
    const { container, registration, reload, watcher } = await setUp();
    const changed = vi.fn();
    watcher.subscribe(changed);
    const worker = registration.download();
    expect(watcher.getState()).toBe('available');
    expect(changed).toHaveBeenCalled();
    vi.advanceTimersByTime(24 * 60 * 60_000);
    expect(reload).not.toHaveBeenCalled();
    expect(worker.postMessage).not.toHaveBeenCalled();

    watcher.apply();
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(reload).not.toHaveBeenCalled();
    container.takeOver();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('offers a version that was already waiting when the app opened', async () => {
    expect((await setUp({ waiting: true })).watcher.getState()).toBe('available');
  });

  it('does not reload this tab when another tab updates: something may be half entered here', async () => {
    const { container, registration, reload, watcher } = await setUp();
    registration.download();
    container.takeOver();
    expect(reload).not.toHaveBeenCalled();
    expect(watcher.getState()).toBe('applied_elsewhere');
    registration.waiting = null;
    watcher.apply();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('says nothing on the first visit', async () => {
    const { container, registration, reload, watcher } = await setUp({ firstVisit: true });
    registration.download();
    container.takeOver();
    expect(watcher.getState()).toBe('none');
    expect(reload).not.toHaveBeenCalled();
  });

  it('looks for a new version at most once an hour, and does not mind being offline', async () => {
    const { registration, watcher } = await setUp();
    watcher.checkForUpdate();
    expect(registration.update).not.toHaveBeenCalled();
    registration.update.mockRejectedValue(new TypeError('offline'));
    vi.advanceTimersByTime(61 * 60_000);
    watcher.checkForUpdate();
    watcher.checkForUpdate();
    expect(registration.update).toHaveBeenCalledTimes(1);
  });
});
