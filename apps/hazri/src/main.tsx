import './polyfills.ts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRouter, RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { listenForInstall } from './lib/install.ts';
import { routeTree } from './routeTree.gen.ts';
import './styles.css';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true } },
});
const router = createRouter({ routeTree, context: { queryClient }, defaultPreload: 'intent' });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

// Chrome 84 brought both this and gaps between flex items; styles.css fills in for older ones.
if (!('WeakRef' in globalThis)) document.documentElement.classList.add('no-flex-gap');

listenForInstall();
registerSW({ immediate: true });
// Ask the browser to never clear this app's storage (the sign-in and the bound phone live there)
// when the phone runs low on space. Installed apps are usually granted this without a prompt.
if ('storage' in navigator && 'persist' in navigator.storage) {
  void navigator.storage.persisted().then((done) => (done ? true : navigator.storage.persist()));
}

const root = document.getElementById('root');
if (!root) throw new Error('#root element missing from index.html');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
