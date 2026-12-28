// Toplu üretimin kaydı (--data, --format all, birden çok film): hangi video hangi girdilerle yapıldı.
// `render … --resume` bununla kaldığı yerden sürer: girdisi değişmemiş ve dosyası yerinde duran video yeniden çizilmez.
// Kayıt <proje>/out/.vithree-batch.json dosyasıdır; yalnız ana süreç yazar (videoların süreçleri yan yana çalışsa da yarış olmaz).
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

/**
 * Bir klasörün özeti: içindeki her dosyanın adı, boyu ve değişme zamanı. Filmin kullandığı görsel, ses ve kod dosyaları için:
 * biri değişince özet değişir ve videolar yeniden yapılır. skip(dosyanın klasöre göre yolu) true ise dosya sayılmaz. Klasör yoksa ''.
 */
export function treeStamp(dir, skip = () => false) {
  const h = createHash('sha1'); let any = false;
  const walk = (d, rel) => {
    let list; try { list = readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of list.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      if (e.isDirectory()) walk(join(d, e.name), r);
      else if (!skip(r)) { try { const s = statSync(join(d, e.name)); h.update(`${r}:${s.size}:${Math.round(s.mtimeMs)};`); any = true; } catch { /* arada silinmiş */ } }
    }
  };
  walk(dir, '');
  return any ? h.digest('hex').slice(0, 16) : '';
}

export function openBatch(project) {
  const file = resolve(project, 'out', '.vithree-batch.json');
  let made = {};
  try { const m = JSON.parse(readFileSync(file, 'utf8')); if (m && typeof m === 'object' && !Array.isArray(m)) made = m; } catch { /* kayıt yok ya da bozuk: hiçbir video yapılmış sayılmaz */ }
  return {
    /** Bir videonun girdilerinin özeti: film dosyasının metni, satırın değerleri, seçenekler, çatının ve projenin dosyaları. */
    digest: (parts) => createHash('sha1').update(JSON.stringify(parts)).digest('hex').slice(0, 20),
    /** Aynı girdilerle yapılmış ve dosyası duran videonun yolu; yoksa null. */
    done(label, digest) {
      const m = made[label];
      if (!m || m.digest !== digest || typeof m.out !== 'string') return null;
      try { return statSync(resolve(project, m.out)).size > 0 ? m.out : null; } catch { return null; }
    },
    record(label, digest, out) {
      made[label] = { digest, out: relative(project, out).split('\\').join('/') };
      try { mkdirSync(dirname(file), { recursive: true }); writeFileSync(`${file}.tmp`, JSON.stringify(made)); renameSync(`${file}.tmp`, file); } catch { /* kayıt yazılamadı: bir sonraki --resume bu videoyu yeniden çizer */ }
    },
  };
}
