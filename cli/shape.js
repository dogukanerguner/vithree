// Metinle tarif edilen biçimler: bir film "shape" alanına birkaç satırlık Sculta betiği yazar ("body = revolve([...]) | mat(...)"),
// sunucu onu katı modele çevirip GLB olarak sayfaya verir. Sculta (sculta-3d, MIT, WebAssembly) isteğe bağlıdır: kurulu değilse
// yalnızca biçim isteyen film durur ve ne kurulacağını söyler. Sonuç betiğin kendisine bağlıdır (saat, rastgelelik yok), bu yüzden
// aynı betik bir sunucuda bir kez kurulur; paralel sekmeler aynı baytları alır.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

export const SHAPE_PACKAGE = 'sculta-3d';
const MAX = 256 * 1024; // bir betik için fazlasıyla yeter; daha uzunu yanlış dosyadır

/** Sculta'yı önce projenin, sonra vithree'nin kendi node_modules'ünde arar. Bulamazsa null. */
export function findShapeEngine(dirs) {
  for (const dir of dirs) {
    try { return createRequire(join(dir, 'package.json')).resolve(SHAPE_PACKAGE); } catch { /* sıradaki klasör */ }
  }
  return null;
}

/** Betiği kuran işlev: `build(code)` → GLB baytları. Motor ilk istekte yüklenir. */
export function shapeBuilder(dirs) {
  let engine = null;
  const memo = new Map();
  const load = () => (engine ??= (async () => {
    const file = findShapeEngine(dirs);
    if (!file) { const e = new Error(`a "shape" is built by Sculta, which is not installed here: run "npm install ${SHAPE_PACKAGE}" in this folder, then run the command again`); e.status = 501; throw e; }
    return import(pathToFileURL(file).href);
  })());
  return (code) => {
    if (!memo.has(code)) {
      memo.set(code, (async () => {
        const { exportMesh } = await load();
        try { return Buffer.from(await exportMesh(code, 'glb', { scene: true })); } catch (e) {
          // Sculta'nın iletisi satırı ve düzeltilmiş hâlini taşır ("line 2: … ; fix: …"): olduğu gibi aktarılır.
          const err = new Error(`the shape did not build: ${String(e?.message ?? e).trim()}`); err.status = 422; throw err;
        }
      })());
      if (memo.size > 64) memo.delete(memo.keys().next().value);
    }
    return memo.get(code);
  };
}

/** Vite eklentisi: POST /__vithree/shape (gövde: betik) → GLB; hata düz metinle döner. */
export function shapePlugin({ dirs }) {
  const build = shapeBuilder(dirs);
  const handle = (req, res) => {
    if (req.method !== 'POST') { res.statusCode = 405; res.end(); return; }
    const parts = []; let size = 0;
    req.on('data', (c) => { size += c.length; if (size <= MAX) parts.push(c); });
    req.on('end', async () => {
      const fail = (status, text) => { res.statusCode = status; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end(text); };
      if (size > MAX) return fail(413, `the shape script is longer than ${MAX / 1024} KB`);
      try {
        const glb = await build(Buffer.concat(parts).toString('utf8'));
        res.setHeader('Content-Type', 'model/gltf-binary'); res.setHeader('Cache-Control', 'no-store'); res.end(glb);
      } catch (e) { fail(e.status ?? 500, e.message); }
    });
  };
  return { name: 'vithree-shape', configureServer(server) { server.middlewares.use('/__vithree/shape', handle); } };
}
