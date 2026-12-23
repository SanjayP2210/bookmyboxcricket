import type { FacilityDto, WebsiteConfig } from '@bookmyboxcricket/shared';
import { ArrowDown, ArrowUp, LandPlot, X } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { PageLoader } from '@/components/ui/Spinner';
import { useFacilities } from '@/features/facilities/use-facilities';
import { getErrorMessage } from '@/lib/api-client';
import { TextField, type SectionProps } from './fields';
import { textOrNull } from './website-draft';

/** Moves an item one place; unchanged at the ends. */
export function moveItem<T>(items: readonly T[], index: number, offset: -1 | 1): T[] {
  const target = index + offset;
  if (target < 0 || target >= items.length) return [...items];
  const next = [...items];
  const [moved] = next.splice(index, 1);
  if (moved !== undefined) next.splice(target, 0, moved);
  return next;
}

/**
 * Which of the business's facilities appear on the website, in which order, with an optional public description.
 * Only facilities that exist (the list is the business's own, from the API) and are active can be added.
 */
export function FacilitiesSection({ draft, onChange, errors, canManage }: SectionProps & { canManage: boolean }) {
  const facilities = useFacilities();
  if (facilities.isPending) return <PageLoader label="Loading facilities…" />;
  if (facilities.isError) {
    return (
      <Card>
        <ErrorState message={getErrorMessage(facilities.error)} onRetry={() => void facilities.refetch()} />
      </Card>
    );
  }

  const byId = new Map<string, FacilityDto>(facilities.data.map((facility) => [facility.id, facility]));
  const selected = draft.facilities;
  const selectedIds = new Set(selected.map((entry) => entry.facilityId));
  const available = facilities.data.filter((facility) => facility.status === 'active' && !selectedIds.has(facility.id));
  const setFacilities = (next: WebsiteConfig['facilities']) => onChange({ facilities: next });

  return (
    <div className="space-y-6">
      {errors.facilities && <Alert tone="error">{errors.facilities}</Alert>}
      <Card
        title="Shown on your website"
        description="Visitors see these facilities in this order. Facilities you do not add stay hidden."
      >
        {selected.length === 0 ? (
          <EmptyState icon={LandPlot} title="No facilities shown" description="Add a facility below to show it on your website." />
        ) : (
          <ol className="space-y-3">
            {selected.map((entry, index) => {
              const facility = byId.get(entry.facilityId);
              const unavailable = !facility || facility.status !== 'active';
              const name = facility?.name ?? 'Unknown facility';
              return (
                <li key={entry.facilityId} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1 text-sm font-medium wrap-anywhere text-slate-900">
                      {name} {unavailable && <Badge tone="warning">Inactive: not shown publicly</Badge>}
                    </span>
                    <fieldset disabled={!canManage} className="flex gap-1">
                      <legend className="sr-only">Actions for {name}</legend>
                      <Button variant="ghost" size="sm" aria-label={`Move ${name} up`} disabled={index === 0} onClick={() => setFacilities(moveItem(selected, index, -1))}>
                        <ArrowUp className="size-4" aria-hidden="true" />
                      </Button>
                      <Button variant="ghost" size="sm" aria-label={`Move ${name} down`} disabled={index === selected.length - 1} onClick={() => setFacilities(moveItem(selected, index, 1))}>
                        <ArrowDown className="size-4" aria-hidden="true" />
                      </Button>
                      <Button variant="dangerGhost" size="sm" aria-label={`Hide ${name}`} onClick={() => setFacilities(selected.filter((item) => item.facilityId !== entry.facilityId))}>
                        <X className="size-4" aria-hidden="true" />
                      </Button>
                    </fieldset>
                  </div>
                  <div className="mt-3">
                    <fieldset disabled={!canManage}>
                      <TextField
                        id={`website-facility-${entry.facilityId}`}
                        label={`Public description for ${name}`}
                        multiline
                        maxLength={300}
                        value={entry.description}
                        error={errors[`facilities.${index}.description`]}
                        onChange={(value) =>
                          setFacilities(selected.map((item) => (item.facilityId === entry.facilityId ? { ...item, description: textOrNull(value) } : item)))
                        }
                      />
                    </fieldset>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </Card>
      <Card title="Available facilities" description="Active facilities of your business that are not shown yet.">
        {available.length === 0 ? (
          <p className="text-sm text-slate-500">
            {facilities.data.length === 0 ? 'You have no facilities yet. Add them on the Facilities page.' : 'Every active facility is already shown.'}
          </p>
        ) : (
          <ul className="space-y-2">
            {available.map((facility) => (
              <li key={facility.id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-slate-900">{facility.name}</span>
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={`Show ${facility.name}`}
                  disabled={!canManage}
                  onClick={() => setFacilities([...selected, { facilityId: facility.id, description: null }])}
                >
                  Show on website
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
