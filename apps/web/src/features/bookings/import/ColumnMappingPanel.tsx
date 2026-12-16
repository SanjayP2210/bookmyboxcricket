import {
  BOOKING_IMPORT_COLUMN_BY_FIELD,
  BOOKING_IMPORT_COLUMNS,
  cellToText,
  reviewBookingImportMapping,
  type BookingImportColumnMapping,
  type BookingImportField,
  type BookingImportSheet,
} from '@bookmyboxcricket/shared';
import { ArrowLeft, ArrowRight, RotateCcw } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Select } from '@/components/ui/Input';
import { NO_VALUE } from '@/lib/format';
import { useIsDesktop } from '@/lib/hooks/use-media-query';

interface ColumnMappingPanelProps {
  sheet: BookingImportSheet;
  mapping: BookingImportColumnMapping;
  suggestedMapping: BookingImportColumnMapping;
  onChange: (mapping: BookingImportColumnMapping) => void;
  onBack: () => void;
  onContinue: () => void;
  /** The rows are being checked by the API. */
  isChecking?: boolean;
}

const NOT_IN_FILE = '';

const headerLabel = (headers: string[], column: number) => headers[column]?.trim() || `Column ${column + 1} (no header)`;
const fieldList = (fields: BookingImportField[]) =>
  fields.map((field) => BOOKING_IMPORT_COLUMN_BY_FIELD[field].header).join(', ');

export function ColumnMappingPanel({
  sheet,
  mapping,
  suggestedMapping,
  onChange,
  onBack,
  onContinue,
  isChecking = false,
}: ColumnMappingPanelProps) {
  const review = reviewBookingImportMapping(mapping, sheet.headers);
  const firstRow = sheet.rows[0];
  const isDesktop = useIsDesktop();
  const firstRowLabel = `First row${firstRow ? ` (row ${firstRow.rowNumber})` : ''}`;
  const fields = BOOKING_IMPORT_COLUMNS.map((column) => {
    const selected = mapping[column.field];
    const selectId = `mapping-${column.field}`;
    return {
      column,
      sample: selected === null ? '' : cellToText(firstRow?.cells[selected] ?? null),
      label: (
        <label htmlFor={selectId} className="flex items-center gap-2 font-medium text-slate-900">
          {column.header}
          {column.required && <Badge tone="info">Required</Badge>}
        </label>
      ),
      select: (
        <Select
          id={selectId}
          value={selected === null ? NOT_IN_FILE : String(selected)}
          aria-invalid={column.required && selected === null ? true : undefined}
          onChange={(event) =>
            onChange({
              ...mapping,
              [column.field]: event.target.value === NOT_IN_FILE ? null : Number(event.target.value),
            })
          }
        >
          <option value={NOT_IN_FILE}>{column.required ? 'Choose a column…' : 'Not in my file'}</option>
          {sheet.headers.map((_header, index) => (
            <option key={index} value={String(index)}>
              {headerLabel(sheet.headers, index)}
            </option>
          ))}
        </Select>
      ),
    };
  });
  const isSuggested = JSON.stringify(mapping) === JSON.stringify(suggestedMapping);

  return (
    <Card
      title="Map columns"
      description="Match each field to a column in your file. Template headers are matched automatically."
      action={
        !isSuggested && (
          <Button variant="ghost" size="sm" onClick={() => onChange(suggestedMapping)}>
            <RotateCcw className="size-3.5" aria-hidden="true" />
            Reset
          </Button>
        )
      }
    >
      <div className="space-y-3">
        {review.missingRequired.length > 0 ? (
          <Alert tone="warning" title="Required fields are not mapped">
            Choose a column for: {fieldList(review.missingRequired)}.
          </Alert>
        ) : (
          review.duplicateColumns.length === 0 && (
            <Alert tone="success">All required fields are mapped.</Alert>
          )
        )}
        {review.duplicateColumns.map(({ column, fields }) => (
          <Alert key={column} tone="error">
            “{headerLabel(sheet.headers, column)}” is chosen for more than one field: {fieldList(fields)}.
          </Alert>
        ))}
        {review.unmatchedColumns.length > 0 && (
          <Alert tone="info" title="Columns that will be ignored">
            {review.unmatchedColumns.map((column) => headerLabel(sheet.headers, column)).join(', ')}
          </Alert>
        )}
      </div>

      {isDesktop ? (
        <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <caption className="sr-only">Column mapping</caption>
            <thead className="bg-slate-50 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase">
              <tr>
                <th scope="col" className="px-4 py-3">Field</th>
                <th scope="col" className="px-4 py-3">Column in your file</th>
                <th scope="col" className="px-4 py-3">{firstRowLabel}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {fields.map(({ column, label, select, sample }) => (
                <tr key={column.field}>
                  <th scope="row" className="px-4 py-3 text-left font-medium whitespace-nowrap text-slate-900">
                    {label}
                  </th>
                  <td className="min-w-56 px-4 py-2">{select}</td>
                  <td className="max-w-64 truncate px-4 py-3 text-slate-600" title={sample}>
                    {sample || NO_VALUE}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul aria-label="Column mapping" className="mt-4 divide-y divide-slate-100 border-y border-slate-100">
          {fields.map(({ column, label, select, sample }) => (
            <li key={column.field} className="space-y-2 py-4 text-sm">
              {label}
              {select}
              <p className="wrap-anywhere text-slate-600">
                <span className="text-slate-500">{firstRowLabel}:</span> {sample || NO_VALUE}
              </p>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
        <Button variant="secondary" onClick={onBack}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          Choose another file
        </Button>
        <Button onClick={onContinue} disabled={!review.isComplete || isChecking}>
          {isChecking ? 'Checking rows…' : 'Review rows'}
          <ArrowRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </Card>
  );
}
