import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

// On phones and tablets 16px text: iOS zooms into focused fields with smaller text.
export const controlClasses =
  'block w-full min-w-0 rounded-lg border-0 bg-white text-sm text-slate-900 shadow-sm ring-1 ring-slate-300 ring-inset max-lg:text-base ' +
  'placeholder:text-slate-400 focus:ring-2 focus:ring-emerald-600 focus:outline-none ' +
  'disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 ' +
  'aria-[invalid=true]:ring-red-400 aria-[invalid=true]:focus:ring-red-500';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(controlClasses, 'h-10 px-3 max-lg:h-11', className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cn(controlClasses, 'h-10 pr-8 pl-3 max-lg:h-11 max-sm:pr-6', className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn(controlClasses, 'min-h-20 px-3 py-2', className)} {...props} />;
}
