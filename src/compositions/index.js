// Kompozisyon kaydı otomatiktir: bu klasördeki her `ad.js` ve `ad/index.js` dosyasının
// defineComposition / film ile üretilmiş bütün dışa aktarımları stüdyoda ve CLI'de görünür.
const modules = import.meta.glob(['./*.js', './*/index.js', '!./index.js'], { eager: true });

export const compositions = {};
for (const mod of Object.values(modules)) {
  for (const value of Object.values(mod)) {
    if (value && typeof value === 'object' && value.id && typeof value.setup === 'function') compositions[value.id] = value;
  }
}

// films/ klasöründeki her JSON dosyası bir senaryodur: kod yazmadan film.
import { film } from 'vithree/kit';
const screenplays = import.meta.glob('../../films/*.json', { eager: true, import: 'default' });
for (const [path, spec] of Object.entries(screenplays)) {
  const id = spec.id ?? path.split('/').pop().replace(/\.json$/, '');
  try { compositions[id] = film({ ...spec, id }); } catch (e) { console.error(`films/${id}.json: ${e.message}`); }
}
