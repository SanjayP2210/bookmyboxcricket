import { CUSTOMER_STATUS_LABELS, type CustomerStatus } from '@bookmyboxcricket/shared';
import { Badge } from '@/components/ui/Badge';

export function CustomerStatusBadge({ status }: { status: CustomerStatus }) {
  return <Badge tone={status === 'active' ? 'success' : 'neutral'}>{CUSTOMER_STATUS_LABELS[status]}</Badge>;
}
