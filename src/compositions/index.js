// Kompozisyon kaydı otomatiktir: bu klasördeki her `ad.js` ve `ad/index.js` dosyasının
// defineComposition / film ile üretilmiş bütün dışa aktarımları stüdyoda ve CLI'de görünür.
const modules = { ...import.meta.glob(['./*.js', './*/index.js', '!./index.js'], { eager: true }), ...import.meta.glob(['@project/compositions/*.js', '@project/compositions/*/index.js'], { eager: true }) }; // @project: bkz. vite.config.js

export const compositions = {};
export const errors = {}; // derlenemeyen film dosyaları: kimlik → { message, file } (stüdyo hatayı ekranda gösterir)
for (const mod of Object.values(modules)) {
  for (const value of Object.values(mod)) {
    if (value && typeof value === 'object' && value.id && typeof value.setup === 'function') compositions[value.id] = value;
  }
}

// films/ ve templates/ klasörlerindeki her JSON dosyası bir videodur: kod yazmadan.
// "template" alanı olanlar reklam/sosyal medya videosu (promo), diğerleri senaryo filmi (film).
import { film, promo } from 'vithree/kit';
const specs = { ...import.meta.glob('../../templates/*.json', { eager: true, import: 'default' }), ...import.meta.glob('@project/films/*.json', { eager: true, import: 'default' }) };
for (const [path, spec] of Object.entries(specs)) {
  const id = spec.id ?? path.split('/').pop().replace(/\.json$/, '');
  try {
    if (spec.template || spec.scenes?.[0]?.type) {
      // "formats": ["wide", "reel", "square"] → tek dosyadan her format: ad, ad-reel, ad-square
      const formats = spec.formats ?? [spec.format ?? 'wide'];
      formats.forEach((format, i) => { const fid = i ? `${id}-${format}` : id; compositions[fid] = promo({ ...spec, id: fid, format }); });
    } else compositions[id] = film({ ...spec, id });
  } catch (e) { errors[id] = { message: e.message, file: path.split('/').slice(-2).join('/') }; console.error(`${path.split('/').slice(-2).join('/')}: ${e.message}`); }
}
