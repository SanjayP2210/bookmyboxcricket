import { Suspense } from 'react';
import { Outlet } from 'react-router';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { PageLoader } from '@/components/ui/Spinner';
import { ConnectionNotice } from '@/features/system/ConnectionNotice';
import { UpdateNotice } from '@/features/system/UpdateNotice';

/** Centred card for the public sign-in pages. */
export function AuthLayout() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-slate-50 px-4 py-10">
      <div className="fixed inset-x-0 top-0 z-20">
        <ConnectionNotice />
        <UpdateNotice />
      </div>
      <BrandLogo className="mb-6 h-18 sm:h-20" />
      <main className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <Suspense fallback={<PageLoader />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}

export function AuthHeading({ title, description }: { title: string; description?: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-xl font-semibold tracking-tight text-slate-900">{title}</h1>
      {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
    </div>
  );
}
