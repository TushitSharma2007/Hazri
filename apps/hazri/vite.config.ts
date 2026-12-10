import { brand } from '@repo/config/brand';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { oldPhones } from './old-phones.postcss.ts';

export default defineConfig({
  // Built for Chrome 64, tested down to 66 (Android 5 and 6 phones stop at Chrome 95 and 106).
  build: { target: 'chrome64', cssTarget: 'chrome64' },
  css: { postcss: { plugins: oldPhones } },
  server: { port: 5490, strictPort: true, host: true },
  plugins: [
    {
      name: 'brand-title',
      transformIndexHtml: (html) => html.replace('%APP_TITLE%', brand.hazri.name),
    },
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      manifest: {
        id: '/',
        name: brand.hazri.name,
        short_name: brand.hazri.name,
        description: 'Staff attendance and salary',
        lang: 'en-IN',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        background_color: '#f6f1e8',
        theme_color: '#1f1a17',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      includeAssets: ['icon.svg', 'favicon-32.png', 'apple-touch-icon.png'],
      // Without the denylist the offline page answers for the app download too.
      workbox: { navigateFallback: '/index.html', navigateFallbackDenylist: [/\.apk$/, /^\/\.well-known\//] },
    }),
  ],
});
