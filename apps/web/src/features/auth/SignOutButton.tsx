import { LogOut } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { SignOutDialog } from './SignOutDialog';

interface SignOutButtonProps {
  className?: string;
  /** Sidebar (dark) or menu (light) styling. */
  variant: 'sidebar' | 'menu';
}

/** Opens the sign-out confirmation. */
export function SignOutButton({ className, variant }: SignOutButtonProps) {
  const [confirming, setConfirming] = useState(false);

  return (
    <div>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setConfirming(true)}
        className={cn(
          'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors max-lg:min-h-11',
          variant === 'sidebar'
            ? 'text-slate-300 hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-emerald-400'
            : 'text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-emerald-600',
          className,
        )}
      >
        <LogOut className="size-4.5 shrink-0" aria-hidden="true" />
        Sign out
      </button>
      <SignOutDialog open={confirming} onClose={() => setConfirming(false)} />
    </div>
  );
}
