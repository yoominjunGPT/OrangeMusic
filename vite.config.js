import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base so the build also works under https://<user>.github.io/OrangeMusic/
  base: './',
  server: {
    // Spotify no longer accepts "localhost" redirect URIs, so always use 127.0.0.1.
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
});
