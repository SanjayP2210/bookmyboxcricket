import { USER_STATUS_LABELS, type UserDto } from '@bookmyboxcricket/shared';
import { Badge } from '@/components/ui/Badge';

export function UserStatusBadge({ user }: { user: Pick<UserDto, 'status' | 'passwordSet'> }) {
  if (user.status === 'disabled') return <Badge tone="danger">{USER_STATUS_LABELS.disabled}</Badge>;
  if (!user.passwordSet) return <Badge tone="warning">Invitation pending</Badge>;
  return <Badge tone="success">{USER_STATUS_LABELS.active}</Badge>;
}

/** Platform-level accounts are not linked to a business; business memberships come with the Businesses module. */
export const PLATFORM_ACCOUNT_BUSINESS_LABEL = 'Platform (no business)';
