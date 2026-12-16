import { onlineManager, useMutation } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PageLoader } from '@/components/ui/Spinner';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { useAppUpdate, type AppUpdateState } from '@/lib/app-update';
import { businessSession, ok } from '@/test/business-session';
import { renderRoutes } from '@/test/render';
import { ApiStatusBadge } from './ApiStatusBadge';
import { ConnectionNotice } from './ConnectionNotice';
import { UpdateNotice } from './UpdateNotice';

vi.mock('@/lib/app-update', () => ({ useAppUpdate: vi.fn() }));
const apply = vi.fn();
const setUpdate = (state: AppUpdateState) => vi.mocked(useAppUpdate).mockReturnValue({ state, apply });

beforeEach(() => setUpdate('none'));
afterEach(() => {
  act(() => onlineManager.setOnline(true));
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('offline', () => {
  it('shows the notice only while offline, and the status badge stops claiming to be online', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ok({ status: 'ok', database: 'connected', environment: 'test' })));
    renderRoutes([{ path: '/', element: <><ConnectionNotice /><ApiStatusBadge /></> }], '/');
    expect(await screen.findByRole('status', { name: 'All systems operational' })).toBeTruthy();
    expect(screen.queryByText('You are offline.')).toBeNull();
    act(() => onlineManager.setOnline(false));
    expect(screen.getByText('You are offline.')).toBeTruthy();
    expect(screen.getByText(/nothing can be saved/)).toBeTruthy();
    expect(screen.getByRole('status', { name: 'You are offline' })).toBeTruthy();
    act(() => onlineManager.setOnline(true));
    expect(screen.queryByText('You are offline.')).toBeNull();
  });

  it('says that nothing can load instead of spinning without end', () => {
    onlineManager.setOnline(false);
    renderRoutes([{ path: '/', element: <PageLoader label="Loading bookings…" /> }], '/');
    expect(screen.getByText(/This will load once you reconnect/)).toBeTruthy();
    expect(screen.queryByText('Loading bookings…')).toBeNull();
  });

  it('opened offline: shows no account data, retries on request and continues once connected', async () => {
    let reachable = false;
    const fetchMock = vi.fn(async (url: string) => {
      if (!reachable) throw new TypeError('Failed to fetch');
      return ok(url.endsWith('/auth/me') ? businessSession('STAFF') : {});
    });
    vi.stubGlobal('fetch', fetchMock);
    onlineManager.setOnline(false);
    renderRoutes([{ path: '/', element: <RequireAuth><p>Business page</p></RequireAuth> }], '/');
    expect(screen.getByRole('heading', { name: 'You are offline' })).toBeTruthy();
    expect(screen.getByText(/not stored on this device/)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/Still offline/)).toBeTruthy();
    expect(screen.queryByText('Business page')).toBeNull();

    reachable = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Business page')).toBeTruthy();
  });
});

describe('a new version', () => {
  function SavingButton() {
    const save = useMutation({ mutationFn: () => new Promise<void>(() => undefined) });
    return <button type="button" onClick={() => save.mutate()}>Save</button>;
  }
  const show = (path: string) => renderRoutes([{ path: '*', element: <><UpdateNotice /><SavingButton /></> }], path);

  it('is offered, and applied only when the user chooses', () => {
    setUpdate('available');
    show('/bookings');
    expect(screen.getByText('A new version of BookMyBox is ready.')).toBeTruthy();
    expect(apply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it('waits while a new booking or an import is being entered', () => {
    setUpdate('available');
    for (const path of ['/bookings/new', '/bookings/import', '/platform/businesses/new']) {
      const { unmount } = show(path);
      expect(screen.queryByText(/new version/)).toBeNull();
      unmount();
    }
  });

  it('cannot be applied while a change is being sent', async () => {
    setUpdate('available');
    show('/bookings/bk1');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect((screen.getByRole('button', { name: 'Saving…' }) as HTMLButtonElement).disabled).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Saving…' }));
    expect(apply).not.toHaveBeenCalled();
  });

  it('says when another tab already updated', () => {
    setUpdate('applied_elsewhere');
    show('/');
    expect(screen.getByText('BookMyBox was updated in another tab.')).toBeTruthy();
  });
});
