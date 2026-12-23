import '@/lib/zod-config';
import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { entryMode } from '@/lib/entry-mode';
import './index.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element #root not found');
}
const root = createRoot(rootElement);
const show = (app: ReactNode) => root.render(<StrictMode>{app}</StrictMode>);

/**
 * Each mode loads only its own code. A business website (on its own hostname or at /sites/<slug>) must not pull in the
 * admin app: it would download hundreds of kilobytes a customer never uses, and the admin app's service worker would
 * cache all of it on their phone.
 */
async function start(): Promise<void> {
  // Development only: template screenshots and visual checks. Removed from production builds.
  if (import.meta.env.DEV && window.location.pathname.startsWith('/__templates/')) {
    const { TemplateShowcase } = await import('@/features/public-site/templates/TemplateShowcase');
    show(<TemplateShowcase id={window.location.pathname.slice('/__templates/'.length)} search={window.location.search} />);
    return;
  }
  const mode = entryMode(window.location);
  if (mode.kind !== 'admin') {
    // A website is not the installable admin app.
    document.querySelector('link[rel="manifest"]')?.remove();
    if (mode.kind === 'site-host') {
      const { SiteApp } = await import('@/app/SiteApp');
      show(<SiteApp />);
    } else {
      const { SlugSiteApp } = await import('@/app/SlugSiteApp');
      show(<SlugSiteApp slug={mode.slug} />);
    }
    return;
  }

  const [{ App }, { startAppUpdates }, { startConnectionTracking }, { startInstallTracking }] = await Promise.all([
    import('@/app/App'),
    import('@/lib/app-update'),
    import('@/lib/connection'),
    import('@/lib/install'),
  ]);
  startConnectionTracking();
  startAppUpdates();
  startInstallTracking();
  show(<App />);
}

void start();
