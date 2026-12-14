import { Compass } from 'lucide-react';
import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
        <Compass className="size-6" aria-hidden="true" />
      </div>
      <p className="mt-4 text-sm font-semibold text-emerald-700">404</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Page not found</h1>
      <p className="mt-2 max-w-sm text-sm text-slate-500">
        The page you are looking for does not exist or has moved.
      </p>
      <Link to="/" className="mt-6 text-sm font-medium text-emerald-700 hover:text-emerald-800">
        Back to dashboard →
      </Link>
    </div>
  );
}
