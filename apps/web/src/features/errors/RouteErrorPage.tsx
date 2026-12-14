import { isRouteErrorResponse, useRouteError } from 'react-router';
import { ErrorState } from '@/components/ui/ErrorState';

export function RouteErrorPage() {
  const error = useRouteError();

  let message = 'An unexpected error occurred. Please reload the page.';
  if (isRouteErrorResponse(error)) message = `${error.status} ${error.statusText}`;
  else if (error instanceof Error && import.meta.env.DEV) message = error.message;

  return (
    <div className="flex min-h-dvh items-center justify-center">
      <ErrorState message={message} onRetry={() => window.location.reload()} />
    </div>
  );
}
