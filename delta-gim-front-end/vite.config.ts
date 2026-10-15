import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

// In development the frontend talks to the backend through the `/api` proxy.
// The backend mounts its routes at the root (e.g. `GET /health`), so the proxy
// strips the `/api` prefix before forwarding to the target.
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
          rewrite: (path) => path.replace(/^\/api/, ''),
        },
      },
    },
  };
});
