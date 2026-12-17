import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// In development the frontend talks to the backend through the `/api` proxy.
// The backend mounts its routes under `API_BASE_PATH` (default `/api`), so the
// proxy forwards the path unchanged — exactly like the production rewrite.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const backendTarget = env.VITE_PROXY_TARGET ?? 'http://localhost:4000';

  return {
    plugins: [
      react(),
      VitePWA({
        // A waiting worker only activates when the member accepts the reload;
        // `PwaUpdatePrompt` registers it through the virtual module.
        registerType: 'prompt',
        injectRegister: false,
        manifest: {
          name: 'DELTA GIM',
          short_name: 'DELTA GIM',
          description: 'Reserva tus clases, revisa tus pases y gestiona el gimnasio.',
          lang: 'es',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait',
          theme_color: '#FF6B00',
          background_color: '#111316',
          icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            {
              src: '/icons/icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          // Push and notification-click handlers; see public/push-sw.js.
          importScripts: ['push-sw.js'],
          navigateFallback: '/index.html',
          // API navigations must never resolve to the app shell.
          navigateFallbackDenylist: [/^\/api\//],
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          cleanupOutdatedCaches: true,
          runtimeCaching: [
            {
              // Authenticated responses are never cached: a shared device must
              // not serve one member's data to another from disk.
              urlPattern: ({ url }: { url: URL }) => url.pathname.startsWith('/api/'),
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'google-fonts-stylesheets',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-webfonts',
                cacheableResponse: { statuses: [0, 200] },
                expiration: {
                  maxEntries: 30,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
              },
            },
          ],
        },
      }),
    ],
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: backendTarget,
          changeOrigin: true,
        },
      },
    },
    build: {
      // Vite 8 runs Rolldown. `manualChunks` is deprecated there and accepts no
      // object form; `codeSplitting.groups` is the supported equivalent.
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-react',
                test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/,
                priority: 30,
              },
              {
                name: 'vendor-mui',
                test: /node_modules[\\/](@mui|@emotion)[\\/]/,
                priority: 20,
              },
              {
                name: 'vendor-gis-query',
                test: /node_modules[\\/](@tanstack|@react-oauth)[\\/]/,
                priority: 10,
              },
            ],
          },
        },
      },
    },
  };
});
