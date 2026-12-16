import { Download } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { detectIosBrowser, useInstall, type InstallState } from '@/lib/install';
import { IosInstallGuide } from './IosInstallGuide';

const MESSAGES: Partial<Record<InstallState, string>> = {
  available: 'Open it from your home screen, in its own window.',
  prompting: 'Answer your browser’s question to continue.',
  dismissed: 'Not installed. You can install it another time.',
  installing: 'Installing. BookMyBox will appear on your home screen or app list.',
  installed: 'Installed. Open BookMyBox from your home screen or app list.',
};

/**
 * Installing the app, on the mobile More page. Shown only where it can be done: with the browser's own dialog, or on
 * an iPhone or iPad by hand. Nothing in the installed app, or where the browser offers no installation.
 */
export function InstallCard() {
  const { state, install } = useInstall();
  const [guideOpen, setGuideOpen] = useState(false);
  const iosBrowser = detectIosBrowser(navigator);
  if (state === 'standalone') return null;
  const message = iosBrowser ? 'Open it from your Home Screen, in its own window.' : MESSAGES[state];
  if (!message) return null;

  return (
    <section aria-label="Install the app" className="flex items-center gap-3 rounded-xl bg-brand-navy p-4 text-white shadow-sm">
      <img src="/brand/pwa-192.png" alt="" width={48} height={48} className="size-12 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1">
        <h2 className="font-semibold">BookMyBox app</h2>
        <p className="text-sm text-slate-300" role="status">
          {message}
        </p>
      </div>
      {iosBrowser ? (
        <>
          <Button variant="secondary" onClick={() => setGuideOpen(true)} aria-haspopup="dialog">
            How to add
          </Button>
          <IosInstallGuide browser={iosBrowser} open={guideOpen} onClose={() => setGuideOpen(false)} />
        </>
      ) : (
        (state === 'available' || state === 'prompting') && (
          <Button onClick={install} disabled={state === 'prompting'}>
            <Download className="size-4" aria-hidden="true" />
            Install
          </Button>
        )
      )}
    </section>
  );
}
