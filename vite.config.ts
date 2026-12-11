import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import legacy from '@vitejs/plugin-legacy';

export default defineConfig({
  plugins: [
    react(),
    legacy({
      targets: ['defaults', 'chrome >= 61', 'ios >= 12', 'safari >= 12'],
      modernPolyfills: true,
    }),
  ],
  server: {
    host: true,
    port: 5173,
  },
});
