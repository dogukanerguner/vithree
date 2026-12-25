// Stüdyo düzenleyicisinin sunucu tarafı: yalnızca geliştirme sunucusunda (vite dev) yaşayan küçük bir Vite eklentisi.
// Tarayıcıdaki düzenleyici film JSON'unu buradan okur ve buraya yazar. Derlemede (vite build) ve
// kare üreten sunucularda (render / still: hmr kapalı) uç noktalar hiç kurulmaz.
//
// Güvenlik kuralları (hepsi her istekte denetlenir):
//  - Yalnızca proje klasöründeki films/ içine, doğrudan o klasörde duran *.json dosyalarına yazılır.
//    Ad yalın bir dosya adıdır: eğik çizgi, "..", mutlak yol, gizli dosya ve başka uzantı reddedilir;
//    gerçek yol (realpath) çözülür ve films/ dışına çıkan sembolik bağlar reddedilir.
//  - İstek aynı kökenden gelmelidir: Host yerel bir ad olmalı, Origin (varsa; yazarken zorunlu) Host ile eşleşmeli,
//    özel bir başlık (X-Vithree-Studio) bulunmalıdır. Başka sitedeki bir form ya da fetch bu başlığı ön uçuş
//    (preflight) olmadan gönderemez; ön uçuşa da izin verilmez.
//  - Gövde JSON'dur (Content-Type: application/json), boyutu sınırlıdır ve yazılacak metin geçerli JSON olmalıdır.
import { promises as fs } from 'node:fs';
import { join, dirname, sep } from 'node:path';

export const STUDIO_HEADER = 'x-vithree-studio';
const PREFIX = '/__studio/';
const MAX_BODY = 2 * 1024 * 1024; // 2 MB: en büyük film dosyasının yüzlerce katı
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*\.json$/; // yalın dosya adı; nokta ile başlayamaz
// Windows'un aygıt adları (CON, NUL, COM1…): uzantı eklense de dosya değil aygıt açılır. Her işletim sisteminde reddedilir
// (film klasörü başka bir makineye taşınabilir kalsın).
const DEVICE = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/i;
const FORMATS_FALLBACK = ['wide'];

class Refuse extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/** Host başlığındaki ad: yerel ad, IP adresi ya da sunucunun izin verdiği adlardan biri mi? (DNS yeniden bağlama saldırısına karşı) */
function hostAllowed(host, allowed) {
  if (typeof host !== 'string' || !host) return false;
  const name = host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.replace(/:\d+$/, '');
  if (name === 'localhost' || name.endsWith('.localhost')) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(name) || /^\[[0-9a-fA-F:.]+\]$/.test(name)) return true; // IP adresi yeniden bağlanamaz
  if (allowed === true) return true;
  return Array.isArray(allowed) && allowed.some((a) => (a.startsWith('.') ? name === a.slice(1) || name.endsWith(a) : name === a));
}

/** İstek stüdyonun kendi sayfasından mı geliyor? Yazma isteklerinde Origin zorunludur. */
function checkOrigin(req, { write, allowedHosts }) {
  const host = req.headers.host;
  if (!hostAllowed(host, allowedHosts)) throw new Refuse(403, 'This host is not allowed');
  if (req.headers[STUDIO_HEADER] !== '1') throw new Refuse(403, 'Missing X-Vithree-Studio header');
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin') throw new Refuse(403, 'Cross-site request');
  const origin = req.headers.origin;
  if (origin == null) { if (write) throw new Refuse(403, 'Missing Origin header'); return; }
  let o;
  try { o = new URL(origin); } catch { throw new Refuse(403, 'Bad Origin header'); }
  if (o.host !== host) throw new Refuse(403, 'Cross-origin request');
}

/** Gövdeyi sınırı aşmadan okur. */
function readBody(req) {
  return new Promise((done, fail) => {
    const declared = Number(req.headers['content-length']);
    if (declared > MAX_BODY) { req.resume(); return fail(new Refuse(413, `Body is larger than ${MAX_BODY} bytes`)); }
    const chunks = [];
    let size = 0, over = false;
    req.on('data', (c) => {
      if (over) return;
      size += c.length;
      if (size > MAX_BODY) { over = true; chunks.length = 0; fail(new Refuse(413, `Body is larger than ${MAX_BODY} bytes`)); return; }
      chunks.push(c);
    });
    req.on('end', () => { if (!over) done(Buffer.concat(chunks).toString('utf8')); });
    req.on('error', fail);
  });
}

const exists = (p) => fs.lstat(p).then((s) => s, () => null);

/**
 * Bir klasörün içindeki yalın adlı JSON dosyasının gerçek yolunu verir; kural dışı her şeyi reddeder.
 * mustExist: dosya yoksa 404. Dönen: { path, real, found }.
 */
async function locate(dir, name, { mustExist }) {
  if (typeof name !== 'string' || !NAME.test(name) || name.includes('..') || DEVICE.test(name)) throw new Refuse(400, 'The file must be a plain name like "my-film.json" (letters, digits, dashes, dots)');
  const realDir = await fs.realpath(dir).catch(() => null);
  const path = join(realDir ?? dir, name);
  const stat = realDir ? await exists(path) : null;
  if (!stat) {
    if (mustExist) throw new Refuse(404, `${name} does not exist`);
    return { path, real: path, found: false, realDir };
  }
  // Sembolik bağ ise gösterdiği yer de aynı klasörün içinde, *.json adlı düz bir dosya olmalıdır.
  const real = await fs.realpath(path).catch(() => null);
  if (!real || dirname(real) !== realDir || !real.endsWith('.json')) throw new Refuse(403, `${name} points outside the folder`);
  const target = await fs.stat(real);
  if (!target.isFile()) throw new Refuse(403, `${name} is not a file`);
  return { path, real, found: true, realDir };
}

/** Klasördeki JSON dosyaları: ad, kimlik alanı ve formatlar (kimlik → dosya eşlemesi tarayıcıda yapılır). */
async function listJson(dir) {
  const names = (await fs.readdir(dir).catch(() => [])).filter((n) => NAME.test(n)).sort();
  const out = [];
  for (const name of names) {
    const entry = { name, id: null, promo: false, formats: null };
    try {
      const { real } = await locate(dir, name, { mustExist: true });
      const spec = JSON.parse(await fs.readFile(real, 'utf8'));
      if (spec && typeof spec === 'object') {
        if (typeof spec.id === 'string') entry.id = spec.id;
        entry.promo = !!(spec.template || spec.scenes?.[0]?.type);
        if (Array.isArray(spec.formats)) entry.formats = spec.formats; else if (entry.promo) entry.formats = [spec.format ?? FORMATS_FALLBACK[0]];
      }
    } catch { /* okunamayan ya da çözülemeyen dosya: yalnızca adıyla listelenir */ }
    out.push(entry);
  }
  return out;
}

/** Kod kompozisyonlarının yolları (salt okunur; düzenleyici yalnızca yolu gösterir). */
async function listCode(base, rel) {
  const dir = join(base, rel), out = [];
  for (const d of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (d.isFile() && d.name.endsWith('.js') && d.name !== 'index.js') out.push({ id: d.name.slice(0, -3), path: `${rel}/${d.name}` });
    else if (d.isDirectory() && await exists(join(dir, d.name, 'index.js'))) out.push({ id: d.name, path: `${rel}/${d.name}/index.js` });
  }
  return out;
}

/**
 * @param {{ project: string, root: string }} dirs project: filmlerin durduğu klasör; root: vithree'nin kendi klasörü (şablonlar).
 */
export default function studioPlugin({ project, root }) {
  const films = join(project, 'films'), templates = join(root, 'templates');
  const inRepo = project === root;

  async function handle(req, url, allowedHosts, watch) {
    const route = url.pathname.slice(PREFIX.length);
    if (route === 'list' && req.method === 'GET') {
      checkOrigin(req, { write: false, allowedHosts });
      return {
        inRepo,
        films: await listJson(films),
        templates: await listJson(templates),
        code: [...await listCode(root, 'src/compositions'), ...(inRepo ? [] : await listCode(project, 'compositions'))],
      };
    }
    if (route === 'file' && req.method === 'GET') {
      checkOrigin(req, { write: false, allowedHosts });
      const where = url.searchParams.get('dir');
      if (where !== 'films' && where !== 'templates') throw new Refuse(400, 'dir must be "films" or "templates"');
      const { real } = await locate(where === 'films' ? films : templates, url.searchParams.get('name'), { mustExist: true });
      return { text: await fs.readFile(real, 'utf8'), writable: where === 'films' };
    }
    if (route === 'save') {
      if (req.method !== 'POST') throw new Refuse(405, 'Use POST');
      checkOrigin(req, { write: true, allowedHosts });
      if (!/^application\/json\s*(;|$)/i.test(req.headers['content-type'] ?? '')) throw new Refuse(415, 'Content-Type must be application/json');
      let body;
      const raw = await readBody(req);
      try { body = JSON.parse(raw); } catch { throw new Refuse(400, 'The request body is not JSON'); }
      if (!body || typeof body !== 'object' || typeof body.text !== 'string') throw new Refuse(400, 'Expected { "name": "film.json", "text": "…" }');
      const create = body.create === true;
      const at = await locate(films, body.name, { mustExist: !create });
      if (create && at.found) throw new Refuse(409, `films/${body.name} already exists`);
      try { JSON.parse(body.text); } catch (e) { throw new Refuse(422, `Not saved: the text is not valid JSON (${e.message})`); }
      if (create) {
        await fs.mkdir(films, { recursive: true });
        watch(); // klasör az önce oluştuysa da izlensin
        const realDir = await fs.realpath(films);
        // 'wx': dosya bu arada oluştuysa (ya da kırık bir sembolik bağ ise) üzerine yazılmaz.
        try { await fs.writeFile(join(realDir, body.name), body.text, { encoding: 'utf8', flag: 'wx' }); } catch (e) {
          if (e.code === 'EEXIST') throw new Refuse(409, `films/${body.name} already exists`);
          throw e;
        }
      } else {
        if (!at.real.startsWith(at.realDir + sep)) throw new Refuse(403, 'Outside films/');
        await fs.writeFile(at.real, body.text, 'utf8');
      }
      return { ok: true, file: `films/${body.name}`, bytes: Buffer.byteLength(body.text) };
    }
    throw new Refuse(404, 'No such studio endpoint');
  }

  return {
    name: 'vithree-studio',
    apply: 'serve', // vite build bu eklentiyi hiç yüklemez
    configureServer(server) {
      // Kare üreten sunucular (render, still, info) canlı yenilemeyi kapatır: orada düzenleyici de yoktur.
      if (server.config.server.hmr === false) return;
      const allowedHosts = server.config.server.allowedHosts;
      // Proje klasörü Vite'ın kökünün dışındaysa (npx vithree) films/ kendiliğinden izlenmez: yeni eklenen bir film
      // (bu pencereden ya da `vithree new` ile) ancak klasör izlenirse stüdyoya düşer.
      const watch = () => { if (!inRepo) server.watcher.add(films); };
      watch();
      server.middlewares.use((req, res, next) => {
        if (!req.url || !req.url.startsWith(PREFIX)) return next();
        const send = (status, data) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.end(JSON.stringify(data));
        };
        let url;
        try { url = new URL(req.url, 'http://studio.invalid'); } catch { return send(400, { error: 'Bad URL' }); }
        handle(req, url, allowedHosts, watch).then((data) => send(200, data), (e) => {
          if (e instanceof Refuse) return send(e.status, { error: e.message });
          server.config.logger.error(`[studio] ${e.stack ?? e}`);
          send(500, { error: 'The studio server could not do that (see the terminal)' });
        });
      });
    },
  };
}
