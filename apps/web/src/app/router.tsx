import { lazy } from 'react';
import { createBrowserRouter } from 'react-router';
import { AppLayout } from '@/components/layout/AppLayout';
import type { RouteHandle } from '@/components/layout/route-title';
import { NotFoundPage } from '@/features/errors/NotFoundPage';
import { RouteErrorPage } from '@/features/errors/RouteErrorPage';

/** Header title for a route. */
const title = (value: string): RouteHandle => ({ title: value });

// Route-level code splitting: each page loads on first visit.
const DashboardPage = lazy(() =>
  import('@/features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const BookingsPage = lazy(() => import('@/features/bookings/BookingsPage').then((m) => ({ default: m.BookingsPage })));
const SchedulePage = lazy(() => import('@/features/schedule/SchedulePage').then((m) => ({ default: m.SchedulePage })));
const CustomersPage = lazy(() =>
  import('@/features/customers/CustomersPage').then((m) => ({ default: m.CustomersPage })),
);
const FacilitiesPage = lazy(() =>
  import('@/features/facilities/FacilitiesPage').then((m) => ({ default: m.FacilitiesPage })),
);
const PaymentsPage = lazy(() => import('@/features/payments/PaymentsPage').then((m) => ({ default: m.PaymentsPage })));
const ReportsPage = lazy(() => import('@/features/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <DashboardPage />, handle: title('Dashboard') },
      { path: 'bookings', element: <BookingsPage />, handle: title('Bookings') },
      { path: 'schedule', element: <SchedulePage />, handle: title('Daily Schedule') },
      { path: 'customers', element: <CustomersPage />, handle: title('Customers') },
      { path: 'facilities', element: <FacilitiesPage />, handle: title('Facilities') },
      { path: 'payments', element: <PaymentsPage />, handle: title('Payments') },
      { path: 'reports', element: <ReportsPage />, handle: title('Reports') },
      { path: 'settings', element: <SettingsPage />, handle: title('Settings') },
      { path: '*', element: <NotFoundPage />, handle: title('Page not found') },
    ],
  },
]);
