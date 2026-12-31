import { defineConfig, normalizePath } from 'vite';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import studioPlugin from './src/studio/server-plugin.js';
import { shapePlugin } from './cli/shape.js';

// Proje klasörü: filmlerin (films/), kendi kompozisyonlarının (compositions/) ve çıktının (out/) durduğu yer.
// Depo içinde çalışırken deponun kendisidir; `npx vithree` ile başka bir klasörden çağrılınca o klasördür (CLI ayarlar).
const here = dirname(fileURLToPath(import.meta.url));
const project = process.env.VITHREE_PROJECT ? resolve(process.env.VITHREE_PROJECT) : here;
// Bağımlılıkların durduğu node_modules: paket başka bir projeye kurulduğunda bir üst düzeye çıkar (hoisting).
const threePath = createRequire(import.meta.url).resolve('three');
const deps = threePath.slice(0, threePath.lastIndexOf('node_modules') + 'node_modules'.length);

export default defineConfig({
  // Stüdyo düzenleyicisinin oku/yaz uç noktaları: yalnızca `vite dev` sunucusunda (derlemede ve render sunucularında yok).
  plugins: [studioPlugin({ project, root: here }), shapePlugin({ dirs: [project, here] })], // biçim betikleri sunucuda kurulur (cli/shape.js)
  // Kompozisyonlar çatıyı paket adıyla içe aktarır: import { ... } from 'vithree'
  resolve: {
    alias: [
      { find: /^vithree\/kit$/, replacement: resolve(here, 'src/kit/index.js') },
      { find: /^vithree$/, replacement: resolve(here, 'src/core/index.js') },
      // Takma adın karşılığı ileri eğik çizgiyle yazılır: Windows yolundaki ters eğik çizgiler glob deseninde kaçış sayılır.
      { find: /^@project\//, replacement: normalizePath(project) + '/' },
      { find: /^@deps\//, replacement: normalizePath(deps) + '/' },
    ],
    dedupe: ['three'], // proje klasöründeki kompozisyonlar da aynı three kopyasını kullanır
  },
  server: { port: 5199, strictPort: false, fs: { allow: [here, project, deps] } },
  // Bağımlılık keşfi kapalı: render sırasında "deps optimized → reload" olmasın.
  optimizeDeps: { noDiscovery: true, include: ['opentype.js', 'geopattern'] },
  // VITHREE_DEPS_DIR: ön paketlenen bağımlılıkların yeri (yoksa node_modules/.vite). CI'da saklanan klasör, salt okunur kurulum, sınamalar.
  ...(process.env.VITHREE_DEPS_DIR && { cacheDir: resolve(process.env.VITHREE_DEPS_DIR) }),
  build: { target: 'esnext' },
});
