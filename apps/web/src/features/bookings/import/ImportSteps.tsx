import { Check, Lock } from 'lucide-react';
import { cn } from '@/lib/cn';

export type ImportStep = 'upload' | 'map' | 'review';

const STEPS: Array<{ id: ImportStep | 'configure' | 'confirm'; label: string }> = [
  { id: 'upload', label: 'Upload file' },
  { id: 'map', label: 'Map columns' },
  { id: 'review', label: 'Review rows' },
  { id: 'configure', label: 'Configure import' },
  { id: 'confirm', label: 'Import' },
];

const AVAILABLE: readonly string[] = ['upload', 'map', 'review'];

/** Progress through the import. The last two steps are shown locked until importing is enabled. */
export function ImportSteps({ current }: { current: ImportStep }) {
  const currentIndex = STEPS.findIndex((step) => step.id === current);

  return (
    <nav aria-label="Import progress" className="mb-6">
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {STEPS.map((step, index) => {
          const locked = !AVAILABLE.includes(step.id);
          const done = !locked && index < currentIndex;
          const active = index === currentIndex;
          return (
            <li
              key={step.id}
              aria-current={active ? 'step' : undefined}
              className={cn(
                'flex items-center gap-2 rounded-lg border px-3 py-2 text-sm',
                active && 'border-emerald-600 bg-emerald-50 font-medium text-emerald-900',
                done && 'border-slate-200 bg-white text-slate-700',
                !active && !done && 'border-slate-200 bg-slate-50 text-slate-500',
              )}
            >
              <span
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                  active && 'bg-emerald-600 text-white',
                  done && 'bg-emerald-100 text-emerald-700',
                  !active && !done && 'bg-slate-200 text-slate-500',
                )}
              >
                {locked ? (
                  <Lock className="size-3" aria-hidden="true" />
                ) : done ? (
                  <Check className="size-3.5" aria-hidden="true" />
                ) : (
                  index + 1
                )}
              </span>
              <span className="min-w-0 truncate">
                {step.label}
                {locked && <span className="sr-only"> (not available yet)</span>}
                {done && <span className="sr-only"> (done)</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
