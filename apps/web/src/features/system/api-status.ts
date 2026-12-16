import type { DatabaseStatus, HealthStatus } from '@bookmyboxcricket/shared';
import type { BadgeTone } from '@/components/ui/Badge';

export interface ApiStatusView {
  tone: BadgeTone;
  /** Full description, shown on wider screens and used as the accessible label. */
  label: string;
  /** Compact text for narrow screens; must still say what is wrong. */
  shortLabel: string;
  dotClassName: string;
}

const DATABASE_LABELS: Record<DatabaseStatus, { label: string; shortLabel: string }> = {
  connected: { label: 'Database connected', shortLabel: 'Online' },
  connecting: { label: 'Database connecting', shortLabel: 'DB connecting' },
  disconnected: { label: 'Database disconnected', shortLabel: 'DB offline' },
  not_configured: { label: 'Database not configured', shortLabel: 'DB not configured' },
};

interface ApiHealthState {
  /** The device has no connection, so the last answer says nothing about now. */
  isOffline?: boolean;
  isPending: boolean;
  isError: boolean;
  data: HealthStatus | undefined;
}

export function getApiStatusView({ isOffline = false, isPending, isError, data }: ApiHealthState): ApiStatusView {
  if (isOffline) {
    return { tone: 'neutral', label: 'You are offline', shortLabel: 'Offline', dotClassName: 'bg-slate-500' };
  }

  if (isError) {
    return { tone: 'danger', label: 'API offline', shortLabel: 'API offline', dotClassName: 'bg-red-500' };
  }

  if (isPending || !data) {
    return {
      tone: 'neutral',
      label: 'Checking API…',
      shortLabel: 'Checking…',
      dotClassName: 'animate-pulse bg-slate-400',
    };
  }

  if (data.status === 'ok') {
    return {
      tone: 'success',
      label: 'All systems operational',
      shortLabel: 'Online',
      dotClassName: 'bg-emerald-500',
    };
  }

  const database = DATABASE_LABELS[data.database];
  return {
    tone: 'warning',
    label: `API online · ${database.label}`,
    shortLabel: database.shortLabel,
    dotClassName: 'bg-amber-500',
  };
}
