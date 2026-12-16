import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { isConnectionError } from '@/lib/api-client';
import { useLogout } from './use-session';

interface SignOutDialogProps {
  open: boolean;
  onClose: () => void;
}

/** Asks before signing out. Stays open while signing out, and when the server could not be reached. */
export function SignOutDialog({ open, onClose }: SignOutDialogProps) {
  const logout = useLogout();
  const navigate = useNavigate();
  // `isPending` only changes on the next render: this also stops a second click before it.
  const requested = useRef(false);

  useEffect(() => {
    if (open) logout.reset();
    // Forget an earlier failure only when the dialog opens (`reset` is stable).
  }, [open]);

  const signOut = () => {
    if (requested.current) return;
    requested.current = true;
    logout.mutate(undefined, {
      onSettled: (_data, error) => {
        // Still signed in when the server could not be reached: let the user try again.
        if (isConnectionError(error)) requested.current = false;
        else void navigate('/login', { replace: true });
      },
    });
  };

  return (
    <Dialog
      open={open}
      onClose={() => !logout.isPending && onClose()}
      title="Sign out?"
      description="Are you sure you want to sign out of BookMyBox?"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={logout.isPending}>
            Cancel
          </Button>
          <Button onClick={signOut} disabled={logout.isPending}>
            {logout.isPending ? 'Signing out…' : 'Sign out'}
          </Button>
        </>
      }
    >
      {logout.isError && <Alert tone="error">Couldn't sign out. Check your connection.</Alert>}
    </Dialog>
  );
}
