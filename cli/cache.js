// Kalıcı kurulum belleğinin sunucu yanı (tarayıcı yanı: src/core/cache.js). Film başına tek dosya:
//   <proje>/node_modules/.cache/vithree/<sürüm>/<film>.bin   (node_modules yoksa işletim sisteminin geçici klasörü)
// Sürüm, çatının kaynak dosyalarının (ad, boy, değişme zamanı) özetidir: kaynak değişince eski bellek kullanılmaz; bir süre sonra silinir.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const MAX = 512 << 20; // tek filmin belleği için üst sınır (bayt)
const TOTAL = 1024 << 20; // bütün filmlerin belleği için üst sınır: aşılınca en uzun süredir kullanılmayan filmlerinki silinir

const IDLE = 30 * 60e3, VERSIONS = 4; // başka sürümün belleği: yarım saattir kullanılmıyorsa ya da son dört sürümün dışında kaldıysa silinir

/** Eski sürümlerin klasörleri. Aynı node_modules'ı paylaşan çalışma ağaçları (git worktree) aynı anda başka sürümlerle çalışabilir: yeni kullanılmış olana dokunulmaz. */
export function pruneVersions(base, keep, now = Date.now()) {
  try {
    const old = readdirSync(base).filter((e) => e !== keep).map((e) => { const p = join(base, e); try { return { p, at: statSync(p).mtimeMs }; } catch { return null; } }).filter(Boolean).sort((a, b) => b.at - a.at);
    old.forEach((e, i) => { if (now - e.at > IDLE || i >= VERSIONS - 1) rmSync(e.p, { recursive: true, force: true }); });
  } catch { /* temizlik yapılamadı: bellek yine çalışır */ }
}

/** Klasör TOTAL'i aşıyorsa en eski kullanılan dosyalar silinir (keep: az önce yazılan, silinmez). */
function prune(dir, keep) {
  try {
    const files = readdirSync(dir).filter((n) => n.endsWith('.bin')).map((n) => { const p = join(dir, n), st = statSync(p); return { p, size: st.size, at: st.mtimeMs }; }).sort((a, b) => a.at - b.at);
    let sum = files.reduce((s, f) => s + f.size, 0);
    for (const f of files) { if (sum <= TOTAL) break; if (f.p === keep) continue; rmSync(f.p, { force: true }); sum -= f.size; }
  } catch { /* temizlik yapılamadı: bellek yine çalışır */ }
}

/* Sürüm, çizimi değiştirebilecek her şeyi sayar: çatının kaynağı (src), paket dosyası, kurulu three'nin sürümü (aralık aynı kalıp paket güncellenebilir) ve projenin kendi
   kodu ile dosyaları (compositions, films/assets: aynı adla değişen bir resim ölçülen pozu değiştirir). Film dosyaları sayılmaz: onların içeriği kayıtların anahtarındadır. */
export function versionOf(root, project = root) {
  const h = createHash('sha1');
  const walk = (dir) => { for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) { const p = join(dir, e.name); if (e.isDirectory()) walk(p); else if (/\.(js|json|glsl)$/.test(e.name)) { const s = statSync(p); h.update(`${p.slice(root.length)}:${s.size}:${Math.round(s.mtimeMs)};`); } } };
  walk(join(root, 'src'));
  try { h.update(readFileSync(join(root, 'package.json'))); } catch { /* paket dosyası okunamadı: yalnız kaynak sayılır */ }
  for (const dep of [join(root, 'node_modules', 'three', 'package.json'), join(project, 'node_modules', 'three', 'package.json')]) { try { h.update(`three:${JSON.parse(readFileSync(dep, 'utf8')).version};`); } catch { /* orada kurulu değil */ } }
  const stat = (dir) => { try { for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) { const p = join(dir, e.name); if (e.isDirectory()) stat(p); else { const s = statSync(p); h.update(`${p.slice(project.length)}:${s.size}:${Math.round(s.mtimeMs)};`); } } } catch { /* klasör yok */ } };
  if (project !== root) stat(join(project, 'compositions'));
  stat(join(project, 'films', 'assets'));
  return h.digest('hex').slice(0, 16);
}

/** Belleği olmayan film için tohum dosyası: önce aynı filmin başka biçimi (ad-reel ↔ ad), yoksa en son kullanılan; hiç yoksa null. */
function seedFor(dir, id) {
  try {
    const base = id.replace(/-(reel|square|wide|portrait|story)$/, ''), files = readdirSync(dir).filter((n) => n.endsWith('.bin')).map((n) => ({ n, p: join(dir, n), at: statSync(join(dir, n)).mtimeMs })).sort((a, b) => b.at - a.at);
    return (files.find((f) => f.n.replace(/\.bin$/, '').replace(/-(reel|square|wide|portrait|story)$/, '') === base) ?? files[0])?.p ?? null;
  } catch { return null; }
}

/** Vite eklentisi: /__vithree/cache uç noktası. off: bellek kapalı (yanıt 204 + x-vithree-cache: off). */
export function buildCachePlugin({ root, project, off = false }) {
  const base = process.env.VITHREE_CACHE_DIR ? process.env.VITHREE_CACHE_DIR : existsSync(join(project, 'node_modules')) ? join(project, 'node_modules', '.cache', 'vithree') : join(tmpdir(), 'vithree-cache'); // VITHREE_CACHE_DIR: belleğin yeri (CI'da saklanan klasör, sınamalar)
  /* Sürüm sunucu kurulurken, sayfa tek bir kaynak dosyası istemeden önce okunur. İlk istekte okunursa araya giren bir kayıt (dosya eski hâliyle yüklendi, sürüm yeni hâliyle
     hesaplandı) eski kodun sonuçlarını yeni sürümün klasörüne yazar ve o bellek kaynak bir daha değişene dek bayat kalır. Yazarken sürüm yeniden okunur: çalışma sürerken kaynak
     değiştiyse hesaplananlar hangi koda ait olduğu belli olmayan bir karışımdır, saklanmaz. */
  const v = off ? null : versionOf(root, project);
  let dir = null;
  const ready = () => { // her istekte: klasör başka bir sürecin temizliğinde silinmiş olabilir; damgası, kullanımda olduğunu söyler
    const first = !dir; dir = join(base, v); mkdirSync(dir, { recursive: true });
    try { const now = new Date(); utimesSync(dir, now, now); } catch { /* salt okunur disk */ }
    if (first) pruneVersions(base, v);
    return dir;
  };
  const handle = (req, res) => {
    const id = new URL(req.url, 'http://x').searchParams.get('id') ?? '';
    if (off) { res.statusCode = 204; res.setHeader('x-vithree-cache', 'off'); res.end(); return; } // kapalı: sayfa bunu görür ve hiçbir şey saklamaz
    if (!/^[\w.-]{1,120}$/.test(id)) { res.statusCode = 404; res.end(); return; }
    try {
      const file = join(ready(), `${id}.bin`);
      if (req.method === 'GET') {
        if (!existsSync(file)) { // bu filmin belleği yok: başka bir biçimi (reel, square) ya da en son açılan film tohum olur; ortak insanlar, hayvanlar ve oda ışığı oradan gelir
          const seed = seedFor(dir, id);
          if (!seed) { res.statusCode = 204; res.end(); return; }
          res.setHeader('Content-Type', 'application/octet-stream'); res.setHeader('Cache-Control', 'no-store'); res.setHeader('x-vithree-cache', 'seed'); res.end(readFileSync(seed)); return;
        }
        try { const now = new Date(); utimesSync(file, now, now); } catch { /* salt okunur disk */ } // son kullanım: temizlik en eskiden başlar
        res.setHeader('Content-Type', 'application/octet-stream'); res.setHeader('Cache-Control', 'no-store'); res.end(readFileSync(file)); return;
      }
      if (req.method === 'POST') {
        const parts = []; let size = 0;
        req.on('data', (c) => { size += c.length; if (size <= MAX) parts.push(c); });
        req.on('end', () => {
          try { if (versionOf(root, project) !== v) { res.statusCode = 204; res.setHeader('x-vithree-cache', 'stale'); res.end(); return; } /* kaynak çalışma sırasında değişti: saklanmaz */ if (size <= MAX) { const tmp = `${file}.${process.pid}.tmp`; writeFileSync(tmp, Buffer.concat(parts)); renameSync(tmp, file); prune(dir, file); } res.statusCode = size <= MAX ? 204 : 413; } catch { res.statusCode = 204; }
          res.end();
        });
        return;
      }
      res.statusCode = 405; res.end();
    } catch { res.statusCode = 204; res.removeHeader('x-vithree-cache'); res.end(); } // okunamayan bellek hata değildir: sayfa her şeyi hesaplar
  };
  // configureServer: Vite'ın kendi ara katmanlarından (HTML'e düşme dahil) önce kaydolur.
  return { name: 'vithree-build-cache', configureServer(server) { server.middlewares.use('/__vithree/cache', handle); } };
}
