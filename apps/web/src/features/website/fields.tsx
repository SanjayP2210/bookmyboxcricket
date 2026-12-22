import type { WebsiteConfig } from '@bookmyboxcricket/shared';
import type { ReactNode } from 'react';
import { FormField } from '@/components/ui/FormField';
import { Input, Textarea } from '@/components/ui/Input';
import { describedBy } from '@/lib/form-errors';
import type { FieldErrors } from './website-draft';

/** What every editing section receives: the draft, a way to change it, the field errors and whether editing is allowed. */
export interface SectionProps {
  draft: WebsiteConfig;
  onChange: (patch: Partial<WebsiteConfig>) => void;
  errors: FieldErrors;
}

interface TextFieldProps {
  id: string;
  label: string;
  value: string | null;
  onChange: (value: string) => void;
  error?: string | undefined;
  hint?: ReactNode;
  multiline?: boolean;
  type?: 'text' | 'email' | 'tel' | 'url';
  maxLength?: number;
  placeholder?: string;
}

/** A labelled text control wired to its hint and error. A blank value is "not set" (null in the draft). */
export function TextField({ id, label, value, onChange, error, hint, multiline = false, type = 'text', maxLength, placeholder }: TextFieldProps) {
  const common = {
    id,
    value: value ?? '',
    maxLength,
    placeholder,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy(id, { hint: Boolean(hint), error: Boolean(error) }),
  } as const;
  return (
    <FormField id={id} label={label} error={error} hint={hint}>
      {multiline ? (
        <Textarea {...common} rows={4} onChange={(event) => onChange(event.target.value)} />
      ) : (
        <Input {...common} type={type} onChange={(event) => onChange(event.target.value)} />
      )}
    </FormField>
  );
}
