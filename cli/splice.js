// Filmin yalnızca bir parçasını yenileme: `render --splice` ve `render --changed`.
//
// H.264 akışı yalnızca anahtar karelerde bölünebilir. Bu yüzden yenilenen aralık, iki ucundaki anahtar karelere kadar genişletilir;
// o aralık yeniden çizilip kodlanır, kalan parçalar bit bit kopyalanır (yeniden kodlanmaz). Kareler zamana bağlı olduğundan
// filmin uzunluğu değiştiyse ekleme yapılamaz: değişiklikten sonraki her kare kaymıştır.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const run = (bin, args) => {
  const r = spawnSync(bin, args, { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.error) throw new Error(`${bin} could not be started (${r.error.message})`);
  if (r.status !== 0) throw new Error(`${bin} failed: ${(r.stderr ?? '').trim().split('\n').slice(-3).join(' ')}`);
  return r.stdout;
};

/** Mevcut mp4: boyut, kare hızı, kare sayısı, ses var mı ve anahtar karelerin sıra numaraları. */
export function probeVideo(file) {
  if (!existsSync(file)) throw new Error(`${file} does not exist: render the whole film first`);
  const j = JSON.parse(run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,pix_fmt,width,height,r_frame_rate', '-of', 'json', file]));
  const v = j.streams.find((s) => s.codec_type === 'video');
  if (!v) throw new Error(`${file} has no video`);
  const [n, d] = v.r_frame_rate.split('/').map(Number);
  // Paketler: sunum zamanına göre sıralanınca sıra numarası kare numarasıdır.
  const pk = run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=pts,flags', '-of', 'csv=p=0', file]).split('\n').map((l) => l.trim().split(',')).filter((p) => p.length >= 2 && p[0] !== '').map((p) => [Number(p[0]), p[1].startsWith('K')]).sort((a, b) => a[0] - b[0]);
  return { codec: v.codec_name, pix: v.pix_fmt, width: v.width, height: v.height, fps: n / d, frames: pk.length, keys: pk.map((p, i) => (p[1] ? i : -1)).filter((i) => i >= 0), hasAudio: j.streams.some((s) => s.codec_type === 'audio') };
}

/** Dosya bu filmin eklenebilir bir render'ı mı? Değilse neden olmadığını söyleyen bir hata atar. */
export function checkSpliceable(file, video, info) {
  const no = (why) => { throw new Error(`${basename(file)} cannot be spliced: ${why}`); };
  if (video.codec !== 'h264' || video.pix !== 'yuv420p') no(`it is ${video.codec}/${video.pix}, not an H.264 file made by vithree`);
  if (video.width !== info.width || video.height !== info.height) no(`it is ${video.width}×${video.height} and the film is ${info.width}×${info.height} (use the same --scale)`);
  if (Math.abs(video.fps - info.fps) > 1e-3) no(`it runs at ${video.fps} fps and the film at ${info.fps}`);
  if (video.frames !== info.durationInFrames) no(`it has ${video.frames} frames and the film now has ${info.durationInFrames}. The length changed, so everything after the change has moved: render the whole film`);
}

/** Aralıkları anahtar karelere genişletir ve birleştirir. ranges: [[ilk, son]]; döner: aynı biçimde, sıralı. Saf. */
export function toKeyframes(ranges, keys, frames) {
  const out = [];
  for (const [a, b] of [...ranges].sort((p, q) => p[0] - q[0])) {
    const from = keys.filter((k) => k <= a).at(-1) ?? 0, to = (keys.find((k) => k > b) ?? frames) - 1, last = out.at(-1);
    if (last && from <= last[1] + 1) last[1] = Math.max(last[1], to); else out.push([from, to]);
  }
  return out;
}
/**
 * `--frames` metni → [[a, b], …]. "90-240", tek kare "90", --splice için virgüllü liste. frames verilmişse (filmin kare sayısı) sınır da
 * sınanır: sondan taşan aralık filmin sonunda biter (clamp), film dışında başlayan aralık hatadır. Ters aralık ("50-10") eskiden
 * render'ı sonsuza dek bekletiyordu, sondan taşan aralık filmde olmayan kareleri çiziyordu.
 */
export function frameRanges(text, frames = null, { clamp = true, many = false } = {}) {
  const say = (why) => new Error(`--frames ${text === true ? '' : text}: ${why}`.replace(' :', ':'));
  if (text === true || String(text).trim() === '') throw say('write the frames to draw, such as --frames 90-240 (one number draws that frame alone)');
  const parts = String(text).split(',');
  if (parts.length > 1 && !many) throw say('one range at a time, such as 90-240 (--splice takes several: 90-120,300-330)');
  return parts.map((part) => {
    const m = /^\s*(\d+)(?:\s*-\s*(\d+))?\s*$/.exec(part);
    if (!m) throw say('write frame numbers, such as 90-240 (vithree info shows the frame range of every step)');
    const a = +m[1], b = m[2] == null ? a : +m[2];
    if (b < a) throw say(`the first frame comes after the last; did you mean ${b}-${a}?`);
    if (frames != null && (a >= frames || (b >= frames && !clamp))) throw say(`the film has ${frames} frames, 0 to ${frames - 1}`);
    return [a, frames != null ? Math.min(b, frames - 1) : b];
  });
}

/** Kare numaralarından aralıklar; aralarında `gap` kareden az boşluk olanlar birleşir. Saf. */
export function toRanges(list, gap = 1) {
  const out = [];
  for (const f of list) { const last = out.at(-1); if (last && f <= last[1] + gap) last[1] = f; else out.push([f, f]); }
  return out;
}

/**
 * Yeni parçaları eski dosyaya ekler. parts: [{ from, to, file }] (uçları anahtar karede). audio: { file, filter } → yeni ses,
 * 'keep' → eski dosyanın sesi olduğu gibi, null → sessiz. Sonuç önce geçici dosyaya yazılır, sonra yerine geçer.
 */
export function spliceVideo({ file, out, video, parts, audio }) {
  const dir = mkdtempSync(join(dirname(out), '.vithree-splice-')), fps = video.fps, q = (p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`;
  try {
    const cuts = [...new Set(parts.flatMap((p) => [p.from, p.to + 1]))].filter((f) => f > 0 && f < video.frames).sort((a, b) => a - b), bounds = [0, ...cuts, video.frames];
    if (cuts.length) run('ffmpeg', ['-y', '-v', 'error', '-i', file, '-map', '0:v:0', '-c', 'copy', '-f', 'segment', '-segment_frames', cuts.join(','), '-reset_timestamps', '1', '-segment_format', 'mp4', join(dir, 'old-%d.mp4')]);
    const list = ['ffconcat version 1.0'];
    for (let i = 0; i < bounds.length - 1; i++) {
      const fresh = parts.find((p) => p.from === bounds[i]), src = fresh ? fresh.file : cuts.length ? join(dir, `old-${i}.mp4`) : file, n = bounds[i + 1] - bounds[i];
      const got = probeVideo(src).frames;
      if (got !== n) throw new Error(`splice: part ${i + 1} has ${got} frames instead of ${n}; render the whole film`);
      list.push(q(src), `duration ${(n / fps).toFixed(6)}`);
    }
    const index = join(dir, 'list.txt'), made = join(dir, 'out.mp4');
    writeFileSync(index, list.join('\n') + '\n');
    run('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', index, ...(audio === 'keep' ? ['-i', file] : audio ? ['-i', audio.file] : []),
      '-map', '0:v:0', ...(audio === 'keep' ? ['-map', '1:a?', '-c:a', 'copy'] : audio ? ['-map', '1:a:0', ...audio.filter, '-c:a', 'aac', '-b:a', '256k'] : []),
      '-c:v', 'copy', '-video_track_timescale', String(timescale(fps)), ...(audio && audio !== 'keep' ? ['-t', (video.frames / fps).toFixed(6)] : []), '-movflags', '+faststart', made]);
    const now = probeVideo(made);
    if (now.frames !== video.frames) throw new Error(`splice: the result has ${now.frames} frames instead of ${video.frames}; the old file was left as it was`);
    renameSync(made, out);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const timescale = (fps) => { let t = Math.round(fps * 1000) / 1000; t = Number.isInteger(t) ? t : 1000 * t; while (t < 10000) t *= 2; return Math.round(t); };

// ── Parmak izi: `--changed` hangi karelerin değiştiğini, filmin küçük bir çizimini öncekiyle karşılaştırarak bulur ──
export const FINGERPRINT_SCALE = 0.25;
/** İki ses özeti (render-entry.js, audioPrint) aynı ses mi? */
export const sameSound = (a, b) => (!a || !b ? !a === !b : a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 2e-4));
export const sidecarOf = (out) => join(dirname(out), `.${basename(out)}.frames.json`);
const sha = (data) => createHash('sha1').update(data).digest('hex');
export const hashFile = (file) => sha(readFileSync(file));
export function readSidecar(out) {
  try { const s = JSON.parse(readFileSync(sidecarOf(out), 'utf8')); return s.version === 1 && existsSync(out) && s.mp4 === hashFile(out) ? s : null; } catch { return null; }
}
export const writeSidecar = (out, data) => writeFileSync(sidecarOf(out), JSON.stringify({ version: 1, mp4: hashFile(out), ...data }));
