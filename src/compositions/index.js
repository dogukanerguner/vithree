// Bütün kompozisyonlar: stüdyo ve sınamalar bunu kullanır. Kayıt otomatiktir: bu klasördeki her `ad.js` ve `ad/index.js` dosyasının
// defineComposition / film ile üretilmiş bütün dışa aktarımları ile films/ ve templates/ altındaki her JSON dosyası.
// Dosyalar ayrı ayrı yüklenir (bkz. ../registry.js): bozuk biri `errors` içine düşer, ötekiler etkilenmez.
import { loadAll } from '../registry.js';

/** compositions: kimlik → kompozisyon · errors: derlenemeyen film dosyaları, kimlik → { message, file } (stüdyo hatayı ekranda gösterir). */
export const { compositions, errors } = await loadAll();
