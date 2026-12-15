import { lazy } from 'react';
import { createBrowserRouter } from 'react-router';
import { AppLayout } from '@/components/layout/AppLayout';
import { BUSINESS_NAVIGATION } from '@/components/layout/navigation';
import { PreviewNotice } from '@/components/layout/PreviewNotice';
import type { RouteHandle } from '@/components/layout/route-title';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { NotFoundPage } from '@/features/errors/NotFoundPage';
import { RouteErrorPage } from '@/features/errors/RouteErrorPage';
import { PlatformLayout } from '@/features/platform/PlatformLayout';

/** Header title for a route. */
const title = (value: string): RouteHandle => ({ title: value });

// Route-level code splitting: each page loads on first visit.
const LoginPage = lazy(() => import('@/features/auth/LoginPage').then((m) => ({ default: m.LoginPage })));
const ForgotPasswordPage = lazy(() =>
  import('@/features/auth/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })),
);
const ResetPasswordPage = lazy(() =>
  import('@/features/auth/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })),
);

const PlatformDashboardPage = lazy(() =>
  import('@/features/platform/PlatformDashboardPage').then((m) => ({ default: m.PlatformDashboardPage })),
);
const UsersPage = lazy(() => import('@/features/platform/users/UsersPage').then((m) => ({ default: m.UsersPage })));
const UserCreatePage = lazy(() =>
  import('@/features/platform/users/UserCreatePage').then((m) => ({ default: m.UserCreatePage })),
);
const UserDetailPage = lazy(() =>
  import('@/features/platform/users/UserDetailPage').then((m) => ({ default: m.UserDetailPage })),
);
const ProfilePage = lazy(() => import('@/features/platform/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const BusinessesPage = lazy(() =>
  import('@/features/platform/PlaceholderPages').then((m) => ({ default: m.BusinessesPage })),
);
const RolesPage = lazy(() => import('@/features/platform/PlaceholderPages').then((m) => ({ default: m.RolesPage })));
const AuditLogsPage = lazy(() =>
  import('@/features/platform/PlaceholderPages').then((m) => ({ default: m.AuditLogsPage })),
);

const DashboardPage = lazy(() =>
  import('@/features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const BookingsPage = lazy(() => import('@/features/bookings/BookingsPage').then((m) => ({ default: m.BookingsPage })));
const BookingImportPage = lazy(() =>
  import('@/features/bookings/import/BookingImportPage').then((m) => ({ default: m.BookingImportPage })),
);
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
  // Public: sign-in pages.
  {
    element: <AuthLayout />,
    errorElement: <RouteErrorPage />,
    children: [
      { path: 'login', element: <LoginPage /> },
      { path: 'forgot-password', element: <ForgotPasswordPage /> },
      { path: 'reset-password', element: <ResetPasswordPage /> },
    ],
  },
  // Platform administration. The guard only shapes navigation; the API checks every request.
  {
    path: '/platform',
    element: (
      <RequireAuth permission="platform.dashboard.read">
        <PlatformLayout />
      </RequireAuth>
    ),
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <PlatformDashboardPage />, handle: title('Dashboard') },
      { path: 'users', element: <UsersPage />, handle: title('User Management') },
      { path: 'users/new', element: <UserCreatePage />, handle: title('Create user') },
      { path: 'users/:id', element: <UserDetailPage />, handle: title('User') },
      { path: 'businesses', element: <BusinessesPage />, handle: title('Businesses') },
      { path: 'roles', element: <RolesPage />, handle: title('Roles & Permissions') },
      { path: 'audit-logs', element: <AuditLogsPage />, handle: title('Audit Logs') },
      { path: 'profile', element: <ProfilePage />, handle: title('Profile') },
      { path: '*', element: <NotFoundPage />, handle: title('Page not found') },
    ],
  },
  // Business admin app (preview: no business data yet).
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppLayout navigation={BUSINESS_NAVIGATION} notice={<PreviewNotice />} />
      </RequireAuth>
    ),
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <DashboardPage />, handle: title('Dashboard') },
      { path: 'bookings', element: <BookingsPage />, handle: title('Bookings') },
      { path: 'bookings/import', element: <BookingImportPage />, handle: title('Import Bookings') },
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
