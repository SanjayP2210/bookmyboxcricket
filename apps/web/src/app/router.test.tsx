import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { stubBusinessApi } from '@/test/business-session';
import { setScreen } from '@/test/screen-size';
import { router } from './router';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('business app', () => {
  it.each(['phone', 'desktop'] as const)('shows no preview banner on a %s', async (size) => {
    setScreen(size);
    stubBusinessApi('BUSINESS_OWNER');
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('navigation', { name: 'Main navigation' })).toBeTruthy();
    expect(screen.queryByRole('note')).toBeNull();
    expect(screen.queryByText(/Reports are not yet/)).toBeNull();
  });
});
