import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/styles/globals.css';
import { bootstrapApp } from '@/app/bootstrap/initApp';
import { App } from '@/App';

const initialRoute = (window as { readonly __DT_INITIAL_ROUTE__?: string }).__DT_INITIAL_ROUTE__;
if (
  typeof initialRoute === 'string' &&
  initialRoute.startsWith('/') &&
  (!window.location.hash || window.location.hash === '#' || window.location.hash === '#/')
) {
  window.location.replace(`#${initialRoute}`);
}

bootstrapApp();

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element "#root" was not found.');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
