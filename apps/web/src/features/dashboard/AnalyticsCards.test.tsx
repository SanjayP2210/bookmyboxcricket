import { todayInTimeZone, type BookingTimeSlotPerformanceDto, type PaymentMethodDistributionDto, type TimeSlotCell } from '@bookmyboxcricket/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { activeHours, formatBookedMinutes, formatHour, intensityStep } from '@/components/charts/TimeSlotHeatmap';
import { dashboard } from '@/test/fixtures';
import { fetchedUrls, ok, stubBusinessApi } from '@/test/business-session';
import { jsonResponse, renderRoutes } from '@/test/render';
import { setScreen } from '@/test/screen-size';
import { BookingTimeSlotCard } from './AnalyticsCards';
import { DashboardPage } from './DashboardPage';

// Recharts needs layout APIs jsdom lacks; the dashboard's own chart is not under test here.
vi.mock('@/components/charts/RevenueTrendChart', () => ({ RevenueTrendChart: () => <p>Revenue chart</p> }));

const TODAY = todayInTimeZone('Asia/Kolkata');

const distribution = (overrides: Partial<PaymentMethodDistributionDto> = {}): PaymentMethodDistributionDto => ({
  from: '2026-12-01',
  to: TODAY,
  currency: 'INR',
  methods: [
    { method: 'cash', amountPaise: 6_500_000, payments: 4, percentage: 35.2 },
    { method: 'upi', amountPaise: 8_000_000, payments: 6, percentage: 43.4 },
    { method: 'card', amountPaise: 0, payments: 0, percentage: 0 },
    { method: 'bank_transfer', amountPaise: 3_950_000, payments: 2, percentage: 21.4 },
    { method: 'other', amountPaise: 0, payments: 0, percentage: 0 },
  ],
  totalPaise: 18_450_000,
  totalPayments: 12,
  ...overrides,
});

function performance(cells: Array<Partial<TimeSlotCell> & Pick<TimeSlotCell, 'day' | 'hour'>> = []): BookingTimeSlotPerformanceDto {
  const full: TimeSlotCell[] = [];
  for (let day = 1; day <= 7; day += 1) {
    for (let hour = 0; hour < 24; hour += 1) {
      const given = cells.find((cell) => cell.day === day && cell.hour === hour);
      full.push({ day: day as TimeSlotCell['day'], hour, bookings: given?.bookings ?? 0, bookedMinutes: given?.bookedMinutes ?? 0 });
    }
  }
  return {
    from: '2026-12-01',
    to: TODAY,
    timeZone: 'Asia/Kolkata',
    cells: full,
    totalBookings: full.reduce((sum, cell) => sum + cell.bookings, 0),
    totalBookedMinutes: full.reduce((sum, cell) => sum + cell.bookedMinutes, 0),
    maxBookings: full.reduce((max, cell) => Math.max(max, cell.bookings), 0),
  };
}

const friday8pm = performance([
  { day: 5, hour: 20, bookings: 12, bookedMinutes: 750 },
  { day: 1, hour: 18, bookings: 3, bookedMinutes: 180 },
]);

function stub(handlers: { payments?: () => Response; slots?: () => Response } = {}, role: 'BUSINESS_OWNER' | 'STAFF' = 'BUSINESS_OWNER') {
  return stubBusinessApi(role, (url) => {
    if (url.includes('/dashboard/payment-method-distribution')) return (handlers.payments ?? (() => ok(distribution())))();
    if (url.includes('/dashboard/booking-time-slot-performance')) return (handlers.slots ?? (() => ok(friday8pm)))();
    if (url.includes('/dashboard?')) return ok(role === 'STAFF' ? dashboard({ money: null, recentPayments: null }) : dashboard());
    return undefined;
  });
}

const renderDashboard = (path = '/') => renderRoutes([{ path: '/', element: <DashboardPage /> }], path);

// The dashboard does not show the time-slot card for now, so its states are tested by mounting the card beside the page.
const renderWithSlotCard = () =>
  renderRoutes(
    [
      {
        path: '/',
        element: (
          <>
            <DashboardPage />
            <BookingTimeSlotCard query={{ from: '2026-12-01', to: TODAY }} periodText="this month" />
          </>
        ),
      },
    ],
    '/',
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('dashboard analytics cards', () => {
  beforeEach(() => setScreen('desktop'));

  it('shows the payment methods collected, with amounts, shares and the total', async () => {
    stub();
    renderDashboard();
    expect(await screen.findByText('Payment Method Distribution')).toBeTruthy();
    expect(await screen.findByText('₹80,000.00')).toBeTruthy(); // UPI
    expect(screen.getByText('₹65,000.00')).toBeTruthy(); // cash
    expect(screen.getByText('₹39,500.00')).toBeTruthy(); // bank transfer
    expect(screen.getByText('43.4%')).toBeTruthy();
    expect(screen.getByText('₹1,84,500.00')).toBeTruthy(); // total
    expect(screen.queryByText('Card')).toBeNull(); // nothing collected by card
  });

  it('shows the heatmap with real counts and a tooltip with the exact count and period', async () => {
    stub();
    renderWithSlotCard();
    expect(await screen.findByText('Booking Time-Slot Performance')).toBeTruthy();
    const cell = await screen.findByLabelText('Friday, 8 PM – 9 PM: 12 bookings, 12 h 30 min booked');
    expect(cell.textContent).toBe('12');
    expect(screen.getByLabelText('Monday, 6 PM – 7 PM: 3 bookings, 3 h booked').textContent).toBe('3');
    // Empty cells inside the busy range are shown as zero.
    expect(screen.getByLabelText('Tuesday, 7 PM – 8 PM: 0 bookings, 0 min booked').textContent).toBe('0');
    expect(screen.getByText('Low')).toBeTruthy();
    expect(screen.getByText('High')).toBeTruthy();
    // Only the hours with activity (6 PM to 8 PM) are listed.
    expect(screen.queryByLabelText(/Monday, 5 PM/)).toBeNull();
  });

  it('asks for the dashboard period and refreshes when it changes', async () => {
    const fetchMock = stub();
    renderDashboard();
    await screen.findByText('₹80,000.00');
    const from = `${TODAY.slice(0, 8)}01`;
    expect(fetchedUrls(fetchMock, '/payment-method-distribution')[0]).toContain(`from=${from}&to=${TODAY}`);

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'today' } });
    await waitFor(() => expect(fetchedUrls(fetchMock, '/payment-method-distribution').at(-1)).toContain(`from=${TODAY}&to=${TODAY}`));
  });

  it('shows loading, then the empty states, when nothing was collected or booked', async () => {
    stub({
      payments: () => ok(distribution({ totalPaise: 0, totalPayments: 0, methods: distribution().methods.map((m) => ({ ...m, amountPaise: 0, payments: 0, percentage: 0 })) })),
      slots: () => ok(performance()),
    });
    renderWithSlotCard();
    expect(screen.getAllByText(/Loading/).length).toBeGreaterThan(0);
    expect(await screen.findByText('No payment data available for this period.')).toBeTruthy();
    expect(await screen.findByText('No bookings in this period')).toBeTruthy();
    expect(screen.queryByRole('img', { name: /Payments collected/ })).toBeNull();
  });

  it('shows an error with a retry on each card, independent of the rest of the dashboard', async () => {
    const failure = () => jsonResponse(500, { success: false, error: { code: 'INTERNAL_ERROR', message: 'Database down' } });
    stub({ payments: failure, slots: failure });
    renderWithSlotCard();
    expect(await screen.findByText('Payment methods could not be loaded')).toBeTruthy();
    expect(await screen.findByText('Time slots could not be loaded')).toBeTruthy();
    expect(screen.getByText("Today's bookings")).toBeTruthy();
  });

  it('leaves Staff without the payment card, and does not ask for it', async () => {
    const fetchMock = stub({}, 'STAFF');
    renderDashboard();
    expect(await screen.findByText("Today's bookings")).toBeTruthy();
    expect(screen.queryByText('Payment Method Distribution')).toBeNull();
    expect(fetchedUrls(fetchMock, '/payment-method-distribution')).toHaveLength(0);
  });

  it('shows the payment card on a phone', async () => {
    setScreen('phone');
    stub();
    renderDashboard();
    expect(await screen.findByText('Payment Method Distribution')).toBeTruthy();
    expect(screen.queryByText('Booking Time-Slot Performance')).toBeNull();
  });

  it('does not show, or ask for, the time-slot card on the dashboard', async () => {
    const fetchMock = stub();
    renderDashboard();
    expect(await screen.findByText('Payment Method Distribution')).toBeTruthy();
    expect(screen.queryByText('Booking Time-Slot Performance')).toBeNull();
    expect(fetchedUrls(fetchMock, '/booking-time-slot-performance')).toHaveLength(0);
  });
});

describe('heatmap helpers', () => {
  it('formats hours and booked time', () => {
    expect([0, 6, 12, 13, 23, 24].map(formatHour)).toEqual(['12 AM', '6 AM', '12 PM', '1 PM', '11 PM', '12 AM']);
    expect([0, 30, 60, 750].map(formatBookedMinutes)).toEqual(['0 min', '30 min', '1 h', '12 h 30 min']);
  });

  it('scales colour relative to the busiest cell, with none for zero', () => {
    expect(intensityStep(0, 10)).toBeNull();
    expect(intensityStep(1, 0)).toBeNull();
    expect(intensityStep(1, 10)).toBe(0);
    expect(intensityStep(10, 10)).toBe(4);
    // A quiet business still uses the full range.
    expect(intensityStep(1, 1)).toBe(4);
    expect(intensityStep(1, 2)).toBe(2);
  });

  it('lists the hours from the first to the last with activity', () => {
    expect(activeHours(performance().cells)).toEqual([]);
    expect(activeHours(friday8pm.cells)).toEqual([18, 19, 20]);
  });
});
