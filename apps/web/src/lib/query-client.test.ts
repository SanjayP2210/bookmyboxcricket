import { MutationObserver, onlineManager } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse } from '@/test/render';
import { ApiClientError, apiRequest, isConnectionError, isUnconfirmedChange } from './api-client';
import { queryClient, SESSION_QUERY_KEY } from './query-client';

function goOffline() {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  onlineManager.setOnline(false);
}

function goOnline() {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  onlineManager.setOnline(true);
}

const pay = () => apiRequest('/bookings/bk1/payments', { method: 'POST', body: { amountPaise: 100 } });

/** Starts a change the way the app's hooks do, with the app's own query client. */
function startChange() {
  const observer = new MutationObserver(queryClient, { mutationFn: pay });
  const unsubscribe = observer.subscribe(() => undefined);
  const result = observer.mutate().then(
    () => null,
    (error: unknown) => error,
  );
  return { observer, result, unsubscribe };
}

beforeEach(() => queryClient.mount());

afterEach(() => {
  goOnline();
  queryClient.unmount();
  queryClient.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('changes without a connection', () => {
  it('fails an offline change at once, sends nothing, and does not send it on reconnect', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { success: true, data: {} }));
    vi.stubGlobal('fetch', fetchMock);
    goOffline();
    const { observer, result, unsubscribe } = startChange();

    const error = await result;
    expect(error).toBeInstanceOf(ApiClientError);
    expect((error as ApiClientError).code).toBe('OFFLINE');
    expect(observer.getCurrentResult()).toMatchObject({ status: 'error', isPaused: false });

    goOnline();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fetchMock).not.toHaveBeenCalled();
    unsubscribe();
  });

  it('never repeats a change whose answer was lost', async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    vi.stubGlobal('fetch', fetchMock);
    const { result, unsubscribe } = startChange();
    expect(((await result) as ApiClientError).code).toBe('NETWORK_ERROR');
    goOffline();
    goOnline();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('tells a change that was not sent from one that may have been saved', () => {
    const error = (code: ApiClientError['code'], status = 0) => new ApiClientError(status, code, 'x');
    expect(isUnconfirmedChange(error('NETWORK_ERROR'))).toBe(true);
    // A gateway timeout page, or a crash after saving.
    expect(isUnconfirmedChange(error('INVALID_RESPONSE', 504))).toBe(true);
    expect(isUnconfirmedChange(error('INTERNAL_ERROR', 500))).toBe(true);
    for (const code of ['OFFLINE', 'VALIDATION_ERROR', 'BOOKING_CONFLICT', 'FORBIDDEN', 'UNAUTHORIZED', 'SERVICE_UNAVAILABLE'] as const) {
      expect(isUnconfirmedChange(error(code))).toBe(false);
    }
    expect(isUnconfirmedChange(null)).toBe(false);
    expect([error('OFFLINE'), error('NETWORK_ERROR'), error('FORBIDDEN', 403), null].map(isConnectionError)).toEqual([true, true, false, false]);
  });
});

describe('an ended session', () => {
  it('signs out and forgets the data that was loaded', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(401, { success: false, error: { code: 'UNAUTHORIZED', message: 'Your session has ended.' } })),
    );
    queryClient.setQueryData(SESSION_QUERY_KEY, { user: { id: 'u1' } });
    queryClient.setQueryData(['customers', 'list', {}], ['Priya Sharma']);
    await queryClient.fetchQuery({ queryKey: ['payments'], queryFn: () => apiRequest('/payments') }).catch(() => undefined);
    expect(queryClient.getQueryData(SESSION_QUERY_KEY)).toBeNull();
    expect(queryClient.getQueryData(['customers', 'list', {}])).toBeUndefined();
  });
});
