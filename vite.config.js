import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  // Kompozisyonlar çatıyı paket adıyla içe aktarır: import { ... } from 'vithree'
  resolve: {
    alias: [
      { find: /^vithree\/kit$/, replacement: fileURLToPath(new URL('./src/kit/index.js', import.meta.url)) },
      { find: /^vithree$/, replacement: fileURLToPath(new URL('./src/core/index.js', import.meta.url)) },
    ],
  },
  server: { port: 5199, strictPort: false },
  // Bağımlılık keşfi kapalı: render sırasında "deps optimized → reload" olmasın.
  optimizeDeps: { noDiscovery: true, include: ['opentype.js', 'geopattern'] },
  build: { target: 'esnext' },
});
