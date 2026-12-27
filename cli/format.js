import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Bir filmin istenen boydaki kimliği: ilk format <ad>, ötekiler <ad>-<format>. Yoksa ne yapılacağını söyler. */
export function formatId(id, format, dirs) {
  const path = dirs.flatMap((d) => ['films', 'templates'].map((s) => resolve(d, s, `${id}.json`))).find((p) => existsSync(p));
  if (format === true || !format) throw new Error('--format needs a name: wide, reel, square, portrait or story');
  if (!path) throw new Error(`--format works with a film from a JSON file, and there is no films/${id}.json. The second size of a film is a film of its own: use its name, such as "${id}-${format}" (vithree list shows them)`);
  const spec = JSON.parse(readFileSync(path, 'utf8')), all = Array.isArray(spec.formats) ? spec.formats : spec.format ? [spec.format] : [];
  const k = all.indexOf(format);
  if (k < 0) throw new Error(`"${id}" has no "${format}" format${all.length ? ` (it has: ${all.join(', ')})` : ''}. Add it to the film: "formats": ${JSON.stringify([...(all.length ? all : ['wide']), format])}, then use "${id}-${format}"`);
  return k ? `${id}-${format}` : id;
}

/** `render <film> --format all`: filmin bütün biçimlerinin kimlikleri (ad, ad-reel, ad-square…); "formats" yoksa yalnız kendisi. */
export function allFormats(id, dirs) {
  const path = dirs.flatMap((d) => ['films', 'templates'].map((s) => resolve(d, s, `${id}.json`))).find((p) => existsSync(p));
  if (!path) return [id];
  const spec = JSON.parse(readFileSync(path, 'utf8')), all = Array.isArray(spec.formats) ? spec.formats : [];
  return [id, ...all.slice(1).map((f) => `${id}-${f}`)];
}
