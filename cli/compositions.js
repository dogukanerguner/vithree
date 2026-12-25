// CLI'nin film kaydına (src/registry.js) baktığı yer: istenen filmin kendi hatası, en yakın adlar ve `vithree list`.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Tarayıcı, yüklenemeyen bir JavaScript dosyası için yalnız "Failed to fetch…" der: asıl hatayı (satırıyla) dev sunucusu bilir. */
export async function explainModule(server, text, { root, project }) {
  const file = text.slice(0, text.indexOf(': ')), path = [resolve(project, file), resolve(root, 'src', file)].find((p) => existsSync(p));
  if (!path || !/dynamically imported module|importing a module script/i.test(text)) return text;
  // Yazım hatasını en açık Node söyler: satır, satırın kendisi ve yeri.
  const r = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: readFileSync(path, 'utf8'), encoding: 'utf8' }), m = /^\[stdin\]:(\d+)\r?\n(.*)\r?\n(.*)[\s\S]*?SyntaxError: (.*)/m.exec(r.stderr ?? '');
  if (r.status && m) return `${file}: line ${m[1]}, column ${m[3].search(/\S/) + 1}: ${m[4]}\n    ${m[1]} | ${m[2]}\n    ${' '.repeat(m[1].length)} | ${m[3]}`;
  try { await server.transformRequest(`/@fs/${path.replace(/\\/g, '/').replace(/^\//, '')}`); } catch (e) {
    const at = e.loc ? `line ${e.loc.line}, column ${e.loc.column + 1}: ` : '';
    return `${file}: ${at}${String(e.message).replace(/\x1b\[[\d;]*m/g, '').split('\n').filter((l) => l.trim() && !l.includes(path)).slice(0, 8).join('\n')}`;
  }
  return `${file}: could not be loaded; one of the files it imports is missing or does not parse`;
}

/** Film derleniyor mu? Derlenmiyorsa ya da yoksa söylenecek iletiyle hata fırlatır. page: withPage'in açtığı boş sayfa. */
export async function requireComposition(page, id, where) {
  const text = await page.evaluate(async (id) => {
    const { loadComposition, problemText } = await import('/src/registry.js');
    return problemText(id, await loadComposition(id));
  }, id);
  if (text) throw new Error(where?.server ? await explainModule(where.server, text, where) : text);
}

/** `vithree list` için düz veri: { films: [{ id, kind, width, height, seconds }], broken: [{ id, file, message }] }. */
export const listCompositions = async (page, server, where) => { const r = await readAll(page); for (const b of r.broken) b.message = (await explainModule(server, `${b.file}: ${b.message}`, where)).slice(b.file.length + 2); return r; };
const readAll = (page) => page.evaluate(async () => {
  const { compositions, errors } = await (await import('/src/registry.js')).loadAll();
  const kind = (c) => (c.promo ? 'ad' : c.screenplay ? 'cartoon' : 'code');
  return {
    films: Object.entries(compositions).map(([id, c]) => ({ id, kind: kind(c), width: c.width, height: c.height, fps: c.fps, seconds: Math.round((c.durationInFrames / c.fps) * 100) / 100 })),
    broken: Object.entries(errors).map(([id, e]) => ({ id, file: e.file, message: e.message })),
  };
});
