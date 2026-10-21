import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

// In development the frontend talks to the backend through the `/api` proxy.
// The backend mounts its routes under `API_BASE_PATH` (default `/api`), so the
// proxy forwards the path unchanged — exactly like the production rewrite.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const backendTarget = env.VITE_PROXY_TARGET ?? 'http://localhost:4000';

  return {
    plugins: [react()],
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
