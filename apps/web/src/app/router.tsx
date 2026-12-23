import { lazy, Suspense, type ReactNode } from 'react';
import { createBrowserRouter, Outlet } from 'react-router';
import { AppLayout } from '@/components/layout/AppLayout';
import { BUSINESS_NAVIGATION, BUSINESS_PROFILE_PATH, MORE_TAB } from '@/components/layout/navigation';
import type { RouteHandle } from '@/components/layout/route-title';
import { AuthLayout } from '@/features/auth/AuthLayout';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { RequireWebsiteAccess } from '@/features/website/RequireWebsiteAccess';
import { RequireBusiness } from '@/features/auth/RequireBusiness';
import { NotFoundPage } from '@/features/errors/NotFoundPage';
import { RouteErrorPage } from '@/features/errors/RouteErrorPage';
import { PublicMessage } from '@/features/public-site/PublicMessage';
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
  import('@/features/platform/businesses/BusinessesPage').then((m) => ({ default: m.BusinessesPage })),
);
const BusinessCreatePage = lazy(() =>
  import('@/features/platform/businesses/BusinessCreatePage').then((m) => ({ default: m.BusinessCreatePage })),
);
const BusinessDetailPage = lazy(() =>
  import('@/features/platform/businesses/BusinessDetailPage').then((m) => ({ default: m.BusinessDetailPage })),
);
const WebsitesPage = lazy(() =>
  import('@/features/platform/websites/WebsitesPage').then((m) => ({ default: m.WebsitesPage })),
);
const WebsiteDetailPage = lazy(() =>
  import('@/features/platform/websites/WebsiteDetailPage').then((m) => ({ default: m.WebsiteDetailPage })),
);
const WebsiteAuditPage = lazy(() =>
  import('@/features/platform/websites/WebsiteAuditPage').then((m) => ({ default: m.WebsiteAuditPage })),
);
const RolesPage = lazy(() => import('@/features/platform/PlaceholderPages').then((m) => ({ default: m.RolesPage })));
const AuditLogsPage = lazy(() =>
  import('@/features/platform/PlaceholderPages').then((m) => ({ default: m.AuditLogsPage })),
);

const DashboardPage = lazy(() =>
  import('@/features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const BookingsPage = lazy(() => import('@/features/bookings/BookingsPage').then((m) => ({ default: m.BookingsPage })));
const BookingCreatePage = lazy(() =>
  import('@/features/bookings/BookingCreatePage').then((m) => ({ default: m.BookingCreatePage })),
);
const BookingDetailPage = lazy(() =>
  import('@/features/bookings/BookingDetailPage').then((m) => ({ default: m.BookingDetailPage })),
);
const BookingImportPage = lazy(() =>
  import('@/features/bookings/import/BookingImportPage').then((m) => ({ default: m.BookingImportPage })),
);
const BookingImportsPage = lazy(() =>
  import('@/features/bookings/import/BookingImportsPage').then((m) => ({ default: m.BookingImportsPage })),
);
const BookingImportDetailPage = lazy(() =>
  import('@/features/bookings/import/BookingImportDetailPage').then((m) => ({ default: m.BookingImportDetailPage })),
);
const SchedulePage = lazy(() => import('@/features/schedule/SchedulePage').then((m) => ({ default: m.SchedulePage })));
const CustomersPage = lazy(() =>
  import('@/features/customers/CustomersPage').then((m) => ({ default: m.CustomersPage })),
);
const CustomerDetailPage = lazy(() =>
  import('@/features/customers/CustomerDetailPage').then((m) => ({ default: m.CustomerDetailPage })),
);
const FacilitiesPage = lazy(() =>
  import('@/features/facilities/FacilitiesPage').then((m) => ({ default: m.FacilitiesPage })),
);
const PaymentsPage = lazy(() => import('@/features/payments/PaymentsPage').then((m) => ({ default: m.PaymentsPage })));
const ReportsPage = lazy(() => import('@/features/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const CollectionsReportPage = lazy(() =>
  import('@/features/reports/CollectionsReportPage').then((m) => ({ default: m.CollectionsReportPage })),
);
const BookingsReportPage = lazy(() =>
  import('@/features/reports/BookingsReportPage').then((m) => ({ default: m.BookingsReportPage })),
);
const OutstandingDuesReportPage = lazy(() =>
  import('@/features/reports/OutstandingDuesReportPage').then((m) => ({ default: m.OutstandingDuesReportPage })),
);
const CustomersReportPage = lazy(() =>
  import('@/features/reports/CustomersReportPage').then((m) => ({ default: m.CustomersReportPage })),
);

/** Reports need reports.read (not Staff); without it a direct link goes to the dashboard. The API checks too. */
const reportRoute = (path: string, element: ReactNode, pageTitle: string) => ({
  path,
  element: (
    <RequireAuth permission="reports.read" redirectTo="/">
      {element}
    </RequireAuth>
  ),
  handle: title(pageTitle),
});
const MorePage = lazy(() => import('@/features/account/MorePage').then((m) => ({ default: m.MorePage })));
const BusinessProfilePage = lazy(() =>
  import('@/features/account/BusinessProfilePage').then((m) => ({ default: m.BusinessProfilePage })),
);
const WebsitePreviewPage = lazy(() =>
  import('@/features/website/WebsitePreviewPage').then((m) => ({ default: m.WebsitePreviewPage })),
);
const TemplatePreviewPage = lazy(() =>
  import('@/features/website/templates/TemplatePreviewPage').then((m) => ({ default: m.TemplatePreviewPage })),
);
const ReviewsPage = lazy(() => import('@/features/reviews/ReviewsPage').then((m) => ({ default: m.ReviewsPage })));
const WebsitePage = lazy(() => import('@/features/website/WebsitePage').then((m) => ({ default: m.WebsitePage })));
const PublicSitePage = lazy(() => import('@/features/public-site/PublicSitePage').then((m) => ({ default: m.PublicSitePage })));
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
  // A business's public website: no sign-in, no admin layout. Its own chunk, so visitors never download the admin app.
  {
    path: '/sites/:slug',
    element: (
      <Suspense fallback={<PublicMessage loading title="Loading…" />}>
        <PublicSitePage />
      </Suspense>
    ),
    errorElement: <RouteErrorPage />,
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
      { path: 'businesses/new', element: <BusinessCreatePage />, handle: title('Create business') },
      { path: 'businesses/:id', element: <BusinessDetailPage />, handle: title('Business') },
      {
        path: 'websites',
        element: (
          <RequireAuth permission="platform.websites.view" redirectTo="/platform">
            <Outlet />
          </RequireAuth>
        ),
        children: [
          { index: true, element: <WebsitesPage />, handle: title('Websites') },
          { path: 'audit', element: <WebsiteAuditPage />, handle: title('Website activity') },
          { path: ':id', element: <WebsiteDetailPage />, handle: title('Website') },
        ],
      },
      { path: 'roles', element: <RolesPage />, handle: title('Roles & Permissions') },
      { path: 'audit-logs', element: <AuditLogsPage />, handle: title('Audit Logs') },
      { path: 'profile', element: <ProfilePage />, handle: title('Profile') },
      { path: '*', element: <NotFoundPage />, handle: title('Page not found') },
    ],
  },
  // Business admin app: needs an active business, chosen on the server. The API checks every request.
  {
    path: '/',
    element: (
      <RequireAuth>
        <RequireBusiness>
          <AppLayout navigation={BUSINESS_NAVIGATION} profilePath={BUSINESS_PROFILE_PATH} showBusinessName />
        </RequireBusiness>
      </RequireAuth>
    ),
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <DashboardPage />, handle: title('Dashboard') },
      { path: 'bookings', element: <BookingsPage />, handle: title('Bookings') },
      {
        path: 'bookings/new',
        element: (
          <RequireAuth permission="bookings.create" redirectTo="/bookings">
            <BookingCreatePage />
          </RequireAuth>
        ),
        handle: title('Booking calendar'),
      },
      {
        path: 'bookings/import',
        element: (
          <RequireAuth permission="bookings.import" redirectTo="/bookings">
            <BookingImportPage />
          </RequireAuth>
        ),
        handle: title('Import Bookings'),
      },
      {
        path: 'bookings/imports',
        element: (
          <RequireAuth permission="bookings.import" redirectTo="/bookings">
            <BookingImportsPage />
          </RequireAuth>
        ),
        handle: title('Import History'),
      },
      {
        path: 'bookings/imports/:id',
        element: (
          <RequireAuth permission="bookings.import" redirectTo="/bookings">
            <BookingImportDetailPage />
          </RequireAuth>
        ),
        handle: title('Import'),
      },
      { path: 'bookings/:id', element: <BookingDetailPage />, handle: title('Booking') },
      { path: 'schedule', element: <SchedulePage />, handle: title('Daily Schedule') },
      { path: 'customers', element: <CustomersPage />, handle: title('Customers') },
      { path: 'customers/:id', element: <CustomerDetailPage />, handle: title('Customer') },
      { path: 'facilities', element: <FacilitiesPage />, handle: title('Facilities') },
      {
        path: 'payments',
        element: (
          <RequireAuth permission="payments.read" redirectTo="/">
            <PaymentsPage />
          </RequireAuth>
        ),
        handle: title('Payments'),
      },
      reportRoute('reports', <ReportsPage />, 'Reports'),
      reportRoute('reports/collections', <CollectionsReportPage />, 'Collections Report'),
      reportRoute('reports/bookings', <BookingsReportPage />, 'Bookings Report'),
      reportRoute('reports/outstanding-dues', <OutstandingDuesReportPage />, 'Outstanding Dues'),
      reportRoute('reports/customers', <CustomersReportPage />, 'Customers Report'),
      {
        path: 'business/website',
        element: (
          <RequireWebsiteAccess>
            <RequireAuth permission="website.view" redirectTo="/">
              <WebsitePage />
            </RequireAuth>
          </RequireWebsiteAccess>
        ),
        handle: title('Website'),
      },
      {
        path: 'business/website/preview',
        element: (
          <RequireWebsiteAccess>
            <RequireAuth permission="website.view" redirectTo="/">
              <WebsitePreviewPage />
            </RequireAuth>
          </RequireWebsiteAccess>
        ),
        handle: title('Website preview'),
      },
      {
        path: 'business/website/templates/:templateId',
        element: (
          <RequireWebsiteAccess>
            <RequireAuth permission="website.view" redirectTo="/">
              <TemplatePreviewPage />
            </RequireAuth>
          </RequireWebsiteAccess>
        ),
        handle: title('Template preview'),
      },
      {
        path: 'business/reviews',
        element: (
          <RequireWebsiteAccess>
            <RequireAuth permission="website.reviews.manage" redirectTo="/">
              <ReviewsPage />
            </RequireAuth>
          </RequireWebsiteAccess>
        ),
        handle: title('Reviews'),
      },
      { path: 'settings', element: <SettingsPage />, handle: title('Settings') },
      { path: BUSINESS_PROFILE_PATH, element: <BusinessProfilePage />, handle: title('Profile') },
      { path: MORE_TAB.path, element: <MorePage />, handle: title('More') },
      { path: '*', element: <NotFoundPage />, handle: title('Page not found') },
    ],
  },
]);
