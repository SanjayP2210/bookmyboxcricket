import {
  PLATFORM_WEBSITE_AUDIT_ACTION_LABELS,
  WEBSITE_STATUS_LABELS,
  type PlatformWebsiteAuditEntryDto,
  type WebsiteStatus,
} from '@bookmyboxcricket/shared';
import { BackLink } from '@/components/ui/BackLink';
import { Badge, type BadgeTone } from '@/components/ui/Badge';

const STATUS_TONES: Record<WebsiteStatus, BadgeTone> = {
  DRAFT: 'neutral',
  PUBLISHED: 'success',
  UNPUBLISHED: 'warning',
  SUSPENDED: 'danger',
};

export function WebsiteStatusBadge({ status }: { status: WebsiteStatus }) {
  return <Badge tone={STATUS_TONES[status]}>{WEBSITE_STATUS_LABELS[status]}</Badge>;
}

export function BackToWebsites() {
  return <BackLink to="/platform/websites">All websites</BackLink>;
}

export const publicSitePath = (slug: string) => `/sites/${slug}`;

/** One line describing what an audit event changed, e.g. "Published → Suspended" or "none → www.sixers.in". */
export function describeWebsiteAuditChange(entry: PlatformWebsiteAuditEntryDto): string {
  if (entry.action === 'business.ownership_transferred') {
    const from = entry.previousOwner?.fullName ?? 'a removed user';
    const to = entry.newOwner?.fullName ?? 'a removed user';
    return `${from} → ${to}`;
  }
  if (entry.hostname) return `${entry.hostname.from ?? 'none'} → ${entry.hostname.to ?? 'none'}`;
  if (entry.fromStatus && entry.toStatus) {
    return `${WEBSITE_STATUS_LABELS[entry.fromStatus]} → ${WEBSITE_STATUS_LABELS[entry.toStatus]}`;
  }
  return PLATFORM_WEBSITE_AUDIT_ACTION_LABELS[entry.action];
}
