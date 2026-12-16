import { isRouteErrorResponse, useRouteError } from 'react-router';
import { ErrorState } from '@/components/ui/ErrorState';

/** A page's code could not be fetched: the device is offline, or a new version replaced the files this tab knows. */
function isMissingPageCode(error: unknown): boolean {
  return error instanceof Error && /dynamically imported module|importing a module script failed/i.test(error.message);
}

export function RouteErrorPage() {
  const error = useRouteError();

  let message = 'An unexpected error occurred. Please reload the page.';
  if (isMissingPageCode(error)) message = 'This page could not be loaded. Check your connection, then try again to get the latest version.';
  else if (isRouteErrorResponse(error)) message = `${error.status} ${error.statusText}`;
  else if (error instanceof Error && import.meta.env.DEV) message = error.message;

  return (
    <div className="flex min-h-dvh items-center justify-center">
      <ErrorState message={message} onRetry={() => window.location.reload()} />
    </div>
  );
}
