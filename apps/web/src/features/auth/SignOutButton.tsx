import { LogOut } from 'lucide-react';
import { useNavigate } from 'react-router';
import { cn } from '@/lib/cn';
import { useLogout } from './use-session';

interface SignOutButtonProps {
  className?: string;
  /** Sidebar (dark) or menu (light) styling. */
  variant: 'sidebar' | 'menu';
}

export function SignOutButton({ className, variant }: SignOutButtonProps) {
  const logout = useLogout();
  const navigate = useNavigate();

  return (
    <div>
      <button
        type="button"
        disabled={logout.isPending}
        onClick={() =>
          logout.mutate(undefined, {
            onSettled: (_data, error) => {
              if (!error || !('code' in error) || error.code !== 'NETWORK_ERROR') {
                void navigate('/login', { replace: true });
              }
            },
          })
        }
        className={cn(
          'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors disabled:opacity-60',
          variant === 'sidebar'
            ? 'text-slate-300 hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-emerald-400'
            : 'text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-emerald-600',
          className,
        )}
      >
        <LogOut className="size-4.5 shrink-0" aria-hidden="true" />
        {logout.isPending ? 'Signing out…' : 'Sign out'}
      </button>
      {logout.isError && (
        <p role="alert" className={cn('px-3 pt-1 text-xs', variant === 'sidebar' ? 'text-red-300' : 'text-red-600')}>
          Couldn't sign out. Check your connection.
        </p>
      )}
    </div>
  );
}
