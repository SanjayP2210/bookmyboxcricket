import type { LucideIcon } from 'lucide-react';
import { useId } from 'react';
import { Button } from './Button';

interface UnavailableActionProps {
  label: string;
  icon?: LucideIcon;
  /** Shown under the button so every user (including touch and screen reader users) sees why it is disabled. */
  reason: string;
}

/** A disabled primary action with its reason displayed visibly and linked via aria-describedby. */
export function UnavailableAction({ label, icon: Icon, reason }: UnavailableActionProps) {
  const reasonId = useId();

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <Button disabled aria-describedby={reasonId}>
        {Icon && <Icon className="size-4" aria-hidden="true" />}
        {label}
      </Button>
      <p id={reasonId} className="text-xs text-slate-500">
        {reason}
      </p>
    </div>
  );
}
