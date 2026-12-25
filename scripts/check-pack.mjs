// Belgelerin andığı her dosya npm paketinde var mı? AGENTS.md, README.md, llms.txt, SKILL.md ve docs/ içindeki yollar `npm pack --dry-run` listesiyle karşılaştırılır.
// Kullanım: node scripts/check-pack.mjs [--list]   (package.json "files" ya da bir belge değişince)
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** Pakete girecek dosyalar ve boyutlar (npm'in kendi hesabı; hiçbir dosya yazılmaz). */
export function packList(cwd = root) {
  const r = spawnSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd, encoding: 'utf8', shell: process.platform === 'win32', maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`npm pack failed: ${r.stderr}`);
  const out = JSON.parse(r.stdout.slice(r.stdout.search(/^[[{]/m))), [p] = Array.isArray(out) ? out : Object.values(out);
  return { files: new Set(p.files.map((f) => f.path)), size: p.size, unpacked: p.unpackedSize };
}
/** Bir belgedeki depo yolları: bağlantılar belgeye, `kod` içindekiler depoya göredir. */
export function pathsIn(doc, text) {
  const found = new Set(), clean = (p) => p.replace(/[#?].*$/, '').replace(/[.,:;)]+$/, '');
  for (const [, to] of text.matchAll(/\]\(([^)\s]+)\)|(?:src|href)="([^"]+)"/g)) if (to && !/^[a-z]+:|^#|^\//i.test(to)) found.add(posix.normalize(posix.join(posix.dirname(doc), clean(to))));
  for (const [, to] of text.matchAll(/(?:src|href|srcset)="([^"]+)"/g)) if (!/^[a-z]+:|^#|^\//i.test(to)) found.add(posix.normalize(posix.join(posix.dirname(doc), clean(to))));
  for (const [p] of text.matchAll(/(?<![\w/.<>@-])(?:docs|films|src|templates|cli|types|scripts|skills)\/[\w./-]*\.(?:json|js|mjs|ts|md|png|jpg|gif|mp4|svg|webp)\b/g)) found.add(clean(p));
  return [...found];
}
// Pakete bilerek girmeyenler: yalnız depoda işe yarayan betikler ve örnek adlar (films/my-film.json).
const SKIP = (doc, path) => /^scripts\//.test(path) || /\bmy-\w+|^films\/(ad|hello|launch)\.json$/.test(path) || (/^README/.test(doc) && /^docs\/media\/|^(ROADMAP|CONTRIBUTING)\.md$/.test(path)); // README: npm, göreli bağlantıları GitHub adresine çevirir; öteki belgeler görselin tam adresini yazar
/** Paketteki belgelerin andığı, depoda olup pakette olmayan ya da hiç olmayan dosyalar: [{ doc, path, why }]. */
export function missingFromPack(files) {
  const docs = [...files].filter((f) => /\.(md|txt)$/.test(f) && !/CHANGELOG|LICENSE|NOTICE/i.test(f)), out = [];
  for (const doc of docs) for (const path of pathsIn(doc, readFileSync(join(root, doc), 'utf8'))) {
    if (SKIP(doc, path) || files.has(path) || files.has(`${path}/index.js`) || [...files].some((f) => f.startsWith(`${path.replace(/\/$/, '')}/`))) continue;
    out.push({ doc, path, why: existsSync(join(root, path)) ? 'is not in the package' : 'does not exist' });
  }
  return out;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { files, size, unpacked } = packList();
  if (process.argv.includes('--list')) console.log([...files].sort().join('\n'));
  const bad = missingFromPack(files);
  for (const b of bad) console.log(`✖ ${b.doc} mentions ${b.path}, which ${b.why}`);
  console.log(`${files.size} files, ${(size / 1024).toFixed(0)} kB packed, ${(unpacked / 1024 / 1024).toFixed(2)} MB unpacked`);
  if (bad.length) process.exit(1);
}
