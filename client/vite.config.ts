import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// En développement (npm run dev), les appels /api, /medias et /socket.io partent vers le serveur de l'appli.
const cible = 'http://localhost:' + (process.env.KAPOUT_PORT || '3456');
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { host: true, port: 5173, proxy: { '/api': cible, '/medias': cible, '/socket.io': { target: cible, ws: true } } },
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1500, target: 'es2020' }
});
