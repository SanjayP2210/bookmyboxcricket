import { LoaderCircle, SearchX } from 'lucide-react';

/** A full-page notice on the public site (loading, not available, failed). Neutral: it belongs to no business. */
export function PublicMessage({ title, text, loading = false, onRetry }: { title: string; text?: string; loading?: boolean; onRetry?: (() => void) | undefined }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-white px-6 text-center text-slate-800">
      {loading ? (
        <div role="status" className="flex items-center gap-3 text-slate-500">
          <LoaderCircle className="size-6 animate-spin" aria-hidden="true" />
          <span>{title}</span>
        </div>
      ) : (
        <>
          <SearchX className="size-10 text-slate-400" aria-hidden="true" />
          <h1 className="text-2xl font-semibold">{title}</h1>
          {text && <p className="max-w-md text-slate-600">{text}</p>}
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="min-h-11 rounded-lg bg-slate-900 px-5 text-sm font-medium text-white hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              Try again
            </button>
          )}
        </>
      )}
    </main>
  );
}
