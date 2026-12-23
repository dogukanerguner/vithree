// Kompozisyon kaydı otomatiktir: bu klasördeki her `ad.js` ve `ad/index.js` dosyasının
// defineComposition / film ile üretilmiş bütün dışa aktarımları stüdyoda ve CLI'de görünür.
const modules = import.meta.glob(['./*.js', './*/index.js', '!./index.js'], { eager: true });

export const compositions = {};
for (const mod of Object.values(modules)) {
  for (const value of Object.values(mod)) {
    if (value && typeof value === 'object' && value.id && typeof value.setup === 'function') compositions[value.id] = value;
  }
}
