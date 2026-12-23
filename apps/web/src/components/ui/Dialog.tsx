import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/cn';
import { useBodyScrollLock } from '@/lib/hooks/use-body-scroll-lock';
import { useVisibleArea } from '@/lib/hooks/use-visible-area';

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer: ReactNode;
  /** While true, Escape does not close the dialog (for example while something is being sent). Off by default. */
  locked?: boolean;
}

/**
 * Modal dialog on the native <dialog> element: focus trapping, Escape and top-layer stacking come built in.
 *
 * Every dialog of the app uses it, so it fits any screen: never wider or taller than what can be seen, with the title
 * and the buttons always in reach while the content between them scrolls.
 */
export function Dialog({ open, onClose, title, description, children, footer, locked = false }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useBodyScrollLock(open);
  useVisibleArea(ref, open);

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
        if (!locked) onClose();
      }}
      onClose={() => {
        // Some browsers close a dialog even though its cancel was refused (Chrome does after a second Escape with no
        // interaction in between). A locked dialog is shown again, so what is in progress is never hidden.
        const dialog = ref.current;
        if (open && locked && dialog && !dialog.open) dialog.showModal();
      }}
      onSubmit={(event) => event.stopPropagation()}
      className={cn(
        'm-auto w-[calc(100vw-2rem)] max-w-md flex-col overflow-hidden rounded-xl bg-white p-0 break-words shadow-xl open:flex backdrop:bg-slate-950/60',
        // The space left by the on-screen keyboard, if it is open (`useVisibleArea`).
        'top-(--covered-top,0px) bottom-(--covered-bottom,0px) max-h-[calc(100dvh-var(--covered-top,0px)-var(--covered-bottom,0px)-2rem)]',
        // Too low for a fixed title and buttons (a phone on its side): the whole dialog scrolls.
        'short-screen:overflow-y-auto short-screen:overscroll-contain',
        // On phones, a sheet at the bottom of the screen.
        'mobile-app:max-sm:mb-0 mobile-app:max-sm:max-h-[calc(90dvh-var(--covered-top,0px)-var(--covered-bottom,0px))] mobile-app:max-sm:w-screen mobile-app:max-sm:max-w-none mobile-app:max-sm:rounded-b-none mobile-app:max-sm:pb-[env(safe-area-inset-bottom)]',
      )}
    >
      {open && (
        <>
          <h2 id={titleId} className="shrink-0 px-5 pt-5 text-base font-semibold text-slate-900">
            {title}
          </h2>
          <div className="min-h-0 flex-auto overflow-y-auto overscroll-contain px-5 pb-2 short-screen:shrink-0 short-screen:overflow-visible">
            {description && (
              <div id={descriptionId} className="pt-2 text-sm text-slate-600">
                {description}
              </div>
            )}
            {children && <div className="pt-4">{children}</div>}
          </div>
          <div className="flex shrink-0 flex-col-reverse gap-2 px-5 pt-4 pb-5 sm:flex-row sm:justify-end">{footer}</div>
        </>
      )}
    </dialog>,
    document.body,
  );
}
