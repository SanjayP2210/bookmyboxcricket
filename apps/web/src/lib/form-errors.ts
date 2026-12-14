import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiClientError } from './api-client';

/**
 * Shows the API's field-level validation errors on the matching form fields.
 * Returns true when at least one error was placed on a field.
 */
export function applyServerFieldErrors<TValues extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<TValues>,
  fields: readonly Path<TValues>[],
): boolean {
  if (!(error instanceof ApiClientError) || !error.details) return false;
  let applied = false;
  for (const detail of error.details) {
    const field = fields.find((name) => name === detail.path);
    if (field) {
      setError(field, { type: 'server', message: detail.message });
      applied = true;
    }
  }
  return applied;
}

/** aria-describedby value linking a field to its hint and error. */
export function describedBy(id: string, options: { hint?: boolean; error?: boolean }): string | undefined {
  const ids = [options.hint ? `${id}-hint` : null, options.error ? `${id}-error` : null].filter(Boolean);
  return ids.length ? ids.join(' ') : undefined;
}
