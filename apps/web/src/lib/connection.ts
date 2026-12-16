import { onlineManager } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { apiRequest, isConnectionError } from './api-client';

/**
 * Whether the device is online. TanStack Query's `onlineManager` holds the answer, so what the app shows and what its
 * queries do always agree: offline they wait, and on reconnect they refresh. Changes never wait (see `query-client`).
 */
export function startConnectionTracking(): void {
  // The manager assumes online until the browser reports a change, which is wrong when the app is opened offline.
  if (!navigator.onLine) onlineManager.setOnline(false);
}

const subscribe = (listener: () => void) => onlineManager.subscribe(listener);
const isOnline = () => onlineManager.isOnline();

export function useIsOnline(): boolean {
  return useSyncExternalStore(subscribe, isOnline);
}

/** Really asks the server, since browsers are sometimes wrong about being offline. Reads resume when it answers. */
export async function checkConnection(): Promise<boolean> {
  try {
    await apiRequest('/health');
  } catch (error) {
    // Any other error is an answer, so the connection works.
    if (isConnectionError(error)) return false;
  }
  onlineManager.setOnline(true);
  return true;
}
