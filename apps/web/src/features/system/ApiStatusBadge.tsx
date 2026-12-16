import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/cn';
import { useIsOnline } from '@/lib/connection';
import { getApiStatusView } from './api-status';
import { useApiHealth } from './use-api-health';

/** Compact API/database status indicator. Demonstrates the end-to-end web → API connection. */
export function ApiStatusBadge() {
  const { data, isPending, isError } = useApiHealth();
  const isOffline = !useIsOnline();
  const view = getApiStatusView({ data, isPending, isError, isOffline });

  return (
    <span role="status" aria-label={view.label}>
      <Badge tone={view.tone}>
        <span className={cn('size-1.5 shrink-0 rounded-full', view.dotClassName)} aria-hidden="true" />
        <span className="hidden whitespace-nowrap sm:inline" aria-hidden="true">
          {view.label}
        </span>
        <span className="whitespace-nowrap sm:hidden" aria-hidden="true">
          {view.shortLabel}
        </span>
      </Badge>
    </span>
  );
}
