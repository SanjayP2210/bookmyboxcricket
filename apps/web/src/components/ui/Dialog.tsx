import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/cn';
import { useBodyScrollLock } from '@/lib/hooks/use-body-scroll-lock';

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer: ReactNode;
}

/** Modal dialog on the native <dialog> element: focus trapping, Escape and top-layer stacking come built in. */
export function Dialog({ open, onClose, title, description, children, footer }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useBodyScrollLock(open);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // Rendered at the end of <body>, so a dialog's form is never nested in a form of the page that opens it (e.g. adding
  // a customer from the booking form). React still bubbles events through the component tree, so submits stop here.
  return createPortal(
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onSubmit={(event) => event.stopPropagation()}
      className={cn(
        'm-auto w-[calc(100%-2rem)] max-w-md rounded-xl bg-white p-0 shadow-xl backdrop:bg-slate-950/60',
        // On phones, a sheet at the bottom of the screen.
        'mobile-app:max-sm:mb-0 mobile-app:max-sm:max-h-[90dvh] mobile-app:max-sm:w-full mobile-app:max-sm:max-w-full mobile-app:max-sm:rounded-b-none mobile-app:max-sm:pb-[env(safe-area-inset-bottom)]',
      )}
    >
      {open && (
        <div className="p-5">
          <h2 id={titleId} className="text-base font-semibold text-slate-900">
            {title}
          </h2>
          {description && (
            <div id={descriptionId} className="mt-2 text-sm text-slate-600">
              {description}
            </div>
          )}
          {children && <div className="mt-4">{children}</div>}
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{footer}</div>
        </div>
      )}
    </dialog>,
    document.body,
  );
}
