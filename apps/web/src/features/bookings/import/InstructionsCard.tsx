import { BOOKING_IMPORT_COLUMNS, BOOKING_IMPORT_INSTRUCTIONS } from '@bookmyboxcricket/shared';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';

export function InstructionsCard() {
  return (
    <Card title="How to prepare your file">
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-600">
        {BOOKING_IMPORT_INSTRUCTIONS.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>

      <h3 className="mt-5 mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">Columns</h3>
      <dl className="divide-y divide-slate-100 text-sm">
        {BOOKING_IMPORT_COLUMNS.map((column) => (
          <div key={column.field} className="py-2">
            <dt className="flex items-center gap-2 font-medium text-slate-900">
              {column.header}
              <Badge tone={column.required ? 'info' : 'neutral'}>{column.required ? 'Required' : 'Optional'}</Badge>
            </dt>
            <dd className="mt-0.5 text-slate-600">{column.format}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
