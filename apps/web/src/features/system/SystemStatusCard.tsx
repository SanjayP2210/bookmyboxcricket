import { Database, Server } from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/ErrorState';
import { PageLoader } from '@/components/ui/Spinner';
import { checkConnection, useIsOnline } from '@/lib/connection';
import { useApiHealth } from './use-api-health';

function StatusRow({ icon, label, value }: { icon: ReactNode; label: string; value: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 py-2.5">
      <div className="flex items-center gap-2.5 text-sm text-slate-600">
        {icon}
        {label}
      </div>
      {value}
    </div>
  );
}

export function SystemStatusCard({ className }: { className?: string }) {
  const { data, isPending, isError, error, refetch } = useApiHealth();
  const online = useIsOnline();

  let content: ReactNode;
  if (!online) {
    content = (
      <ErrorState title="You are offline" message="The status is unknown until you reconnect." onRetry={() => void checkConnection()} />
    );
  } else if (isPending) {
    content = <PageLoader label="Checking API…" />;
  } else if (isError) {
    content = (
      <ErrorState title="API unreachable" message={error.message} onRetry={() => void refetch()} />
    );
  } else {
    content = (
      <div className="divide-y divide-slate-100">
        <StatusRow
          icon={<Server className="size-4 text-slate-400" aria-hidden="true" />}
          label="API server"
          value={<Badge tone="success">Online · {data.environment}</Badge>}
        />
        <StatusRow
          icon={<Database className="size-4 text-slate-400" aria-hidden="true" />}
          label="Database"
          value={
            <Badge tone={data.database === 'connected' ? 'success' : 'warning'}>
              {data.database.replace('_', ' ')}
            </Badge>
          }
        />
      </div>
    );
  }

  return (
    <Card title="System status" description="Live connection to the BookMyBox API" className={className}>
      {content}
    </Card>
  );
}
