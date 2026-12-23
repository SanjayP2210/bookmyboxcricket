import { BUSINESS_STATUS_LABELS, type BusinessStatus } from '@bookmyboxcricket/shared';
import type { ComponentProps } from 'react';
import { BackLink } from '@/components/ui/BackLink';
import { Badge } from '@/components/ui/Badge';
import { Select } from '@/components/ui/Input';

export function BusinessStatusBadge({ status }: { status: BusinessStatus }) {
  return <Badge tone={status === 'active' ? 'success' : 'danger'}>{BUSINESS_STATUS_LABELS[status]}</Badge>;
}

/** Whether the platform lets the business use the Website Builder. */
export function WebsiteAccessBadge({ enabled }: { enabled: boolean }) {
  return <Badge tone={enabled ? 'success' : 'danger'}>{enabled ? 'Enabled' : 'Disabled'}</Badge>;
}

export function BackToBusinesses() {
  return <BackLink to="/platform/businesses">All businesses</BackLink>;
}

const resolvedZone = (zone: string): string => new Intl.DateTimeFormat('en-US', { timeZone: zone }).resolvedOptions().timeZone;

/**
 * Timezones to offer: the browser's list plus the `include`d names (the default and the current value). Browsers list
 * some zones by legacy alias (e.g. "Asia/Calcutta" for "Asia/Kolkata"); an alias of an included name is left out.
 */
export function timeZoneOptions(include: readonly string[]): string[] {
  const wanted = [...new Set(include.filter(Boolean))];
  const aliases = new Set(wanted.map(resolvedZone));
  const listed = Intl.supportedValuesOf('timeZone').filter((zone) => !wanted.includes(zone) && !aliases.has(zone));
  return [...wanted, ...listed].sort((a, b) => a.localeCompare(b));
}

/** A select of IANA timezones (for react-hook-form's `register`). */
export function TimeZoneSelect({ include, ...props }: ComponentProps<typeof Select> & { include: string[] }) {
  const options = timeZoneOptions(include);
  return (
    <Select {...props}>
      {options.map((zone) => (
        <option key={zone} value={zone}>
          {zone.replaceAll('_', ' ')}
        </option>
      ))}
    </Select>
  );
}
