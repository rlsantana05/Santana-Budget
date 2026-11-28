import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createBudgetApiMiddleware } from './server/api.mjs';

function sqliteApiPlugin() {
  const middleware = createBudgetApiMiddleware();
  return {
    name: 'santana-sqlite-api',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), sqliteApiPlugin()],
  server: {
    port: 5173,
    host: true,
    watch: {
      ignored: ['**/data/**'],
    },
  },
});
