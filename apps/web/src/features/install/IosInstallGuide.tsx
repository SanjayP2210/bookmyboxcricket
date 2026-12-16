import { Share, SquarePlus } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import type { IosBrowser } from '@/lib/install';

interface IosInstallGuideProps {
  browser: IosBrowser;
  open: boolean;
  onClose: () => void;
}

/** How to add the app on an iPhone or iPad. Only the user can do it there: a website cannot ask. */
export function IosInstallGuide({ browser, open, onClose }: IosInstallGuideProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Add BookMyBox to your Home Screen"
      description="On iPhone and iPad you add it yourself, from Safari."
      footer={<Button onClick={onClose}>Got it</Button>}
    >
      <ol className="space-y-4 text-sm text-slate-700">
        <Step number={1}>
          Open BookMyBox in <strong>Safari</strong>
          {browser === 'safari' ? ' (you are there now).' : '. You are using another browser now.'}
        </Step>
        <Step number={2}>
          Tap the <strong>Share</strong> button <Share className="inline size-4 align-text-bottom text-sky-600" aria-hidden="true" />, a square with an
          arrow pointing up. If you don't see it, tap <strong>•••</strong> first.
        </Step>
        <Step number={3}>
          Scroll down and choose <strong>Add to Home Screen</strong>{' '}
          <SquarePlus className="inline size-4 align-text-bottom text-slate-600" aria-hidden="true" />.
        </Step>
        <Step number={4}>
          Tap <strong>Add</strong>.
        </Step>
      </ol>
      <p className="mt-4 text-xs text-slate-500">You may need to sign in again when you open it for the first time.</p>
    </Dialog>
  );
}

function Step({ number, children }: { number: number; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-navy text-xs font-semibold text-white" aria-hidden="true">
        {number}
      </span>
      <span className="min-w-0 leading-6">{children}</span>
    </li>
  );
}
