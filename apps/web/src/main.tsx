import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/app/App';
import { startAppUpdates } from '@/lib/app-update';
import { startConnectionTracking } from '@/lib/connection';
import { startInstallTracking } from '@/lib/install';
import './index.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element #root not found');
}

startConnectionTracking();
startAppUpdates();
startInstallTracking();

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
