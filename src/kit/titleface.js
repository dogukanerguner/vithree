// Tohumun seçtiği yazı karakteri başlıklara uyuyor mu? Reklam (promo.js) ve senaryo (film.js) ortak kullanır.
import { typeface } from './typefaces.js';

const SCRIPT_FACES = ['pacifico', 'caveat']; // büyük harfle dizilmeyen el yazısı karakterler
/** Tümüyle büyük harf mi? Tek harf ("A") ya da rakam sayılmaz. */
const isCaps = (s) => /\p{Lu}{2}/u.test(s) && s === s.toUpperCase();

/** Tohumdan karakter: başlıklardan (titles) biri tümüyle büyük harfse el yazısı atlanır, sıradaki tohum denenir. Elle yazılan karakter buraya gelmez. */
export function seededFace(seed, titles) {
  let face = typeface(seed);
  if (titles.some((s) => typeof s === 'string' && isCaps(s))) for (let n = 1; SCRIPT_FACES.includes(face?.id) && n < 40; n++) face = typeface(seed + n);
  return face;
}
