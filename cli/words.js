// Komut satırında ilk kez yazan birinin söyledikleri: dosya yoluyla verilen film adı, tek çizgili seçenek, başka araçlardan alışılmış komut adları.
// Saf işlevler (cli/vithree.js ve sınamalar kullanır).
import { nearest } from '../src/kit/validate.js';

/** Başka araçlarda aynı işi yapan komutların adları. */
const SAME = { preview: 'dev', start: 'dev', studio: 'dev', serve: 'dev', open: 'dev', edit: 'dev', create: 'new', init: 'new', add: 'new', build: 'render', export: 'render', make: 'render', video: 'render', check: 'lint', validate: 'info', show: 'info', frame: 'still', screenshot: 'still', image: 'still', templates: 'list', ls: 'list', films: 'list' };
/** Bilinmeyen komutun iletisi. isFilm: o adda bir film var mı? */
export function unknownCommand(cmd, known, isFilm = () => false) {
  const id = filmArg(cmd);
  if (isFilm(id)) return `"${cmd}" is a film, and a command comes first: vithree render ${id} (or info, still, sheet, lint)`;
  const near = SAME[cmd.toLowerCase()] ?? nearest(cmd, known)[0];
  return `Unknown command "${cmd}".${near ? ` Did you mean "${near}"?` : ''} The commands: ${known.join(', ')}. vithree --help explains them`;
}

/** "films/party.json", "./films/party.json", "party.json" → "party". Başka her ad olduğu gibi kalır. */
export const filmArg = (a) => (/\.json$/i.test(a) || /^(\.[\\/])?(films|templates|compositions)[\\/]/.test(a) ? a.split(/[\\/]/).filter((p, i, all) => !(i && i === all.length - 1 && p === 'index.js')).pop().replace(/\.(json|js)$/i, '') : a);

const SHORT = { o: 'out', f: 'frame', s: 'scale', q: 'crf', c: 'concurrency' };
/**
 * Film alan komutların konum argümanları: [komut, film…]. still'de filmin ardındaki sayılar kare numarasıdır (opt.frame yazılır).
 * Seçeneğe benzeyen argüman (-o, çıktı dosyası) film sayılmaz; ne yazılacağı söylenerek Error fırlatılır. isFilm: o adda bir film var mı?
 */
export function filmArgs(cmd, pos, opt, isFilm = () => false) {
  const out = [cmd];
  for (const a of pos.slice(1)) {
    if (/^-[a-z]/i.test(a)) { const long = cmd === 'render' && a[1] === 'f' ? 'frames' : SHORT[a[1].toLowerCase()]; throw new Error(`${cmd}: there is no option ${a}${long ? ` (write --${long})` : ''}; vithree ${cmd} --help lists them`); }
    if (/\.(mp4|webm|mov|gif|png|jpe?g)$/i.test(a)) throw new Error(`${cmd}: "${a}" is not a film. To choose the file that is written: --out ${/[\\/]/.test(a) ? a : `out/${a}`}`);
    if (cmd === 'still' && out.length > 1 && /^\d+(,\d+)*$/.test(a) && !isFilm(a)) { opt.frame = opt.frame == null ? a : `${opt.frame},${a}`; continue; }
    out.push(filmArg(a));
  }
  return out;
}

/** Filmin adından dosya adı: "My Birthday Film!" → my-birthday-film; yazılacak harf kalmazsa boş metin. */
export const slug = (name) => String(name).replace(/ı/g, 'i').replace(/ß/g, 'ss').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** ffmpeg nasıl kurulur? */
export const ffmpegHelp = (platform = process.platform) => `ffmpeg is not installed, or not on the PATH; the video is made with it. Install it: ${platform === 'darwin' ? 'brew install ffmpeg' : platform === 'win32' ? 'winget install Gyan.FFmpeg (then open a new terminal)' : 'sudo apt install ffmpeg (or the package of your system)'}. Everything but render and audio works without it`;

/** --frame yazılmamış still: filmin ortasına en yakın adımın (reklamda sahnenin) orta karesi; siyah ilk kare değil. segments: [[t0, t1]] saniye. */
export function goodFrame(segments, frames, fps) {
  const mid = frames / 2, all = segments.map(([a, b], i) => ({ i, f: Math.min(frames - 1, Math.max(0, Math.round(((a + b) / 2) * fps))), long: b - a })).filter((s) => s.long > 0.2);
  const best = all.sort((a, b) => Math.abs(a.f - mid) - Math.abs(b.f - mid))[0];
  return best ? { frame: best.f, index: best.i + 1 } : { frame: Math.floor(mid), index: null };
}
