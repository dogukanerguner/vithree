// Sesin CLI tarafı: kompozisyonun sesini tarayıcıda çevrimdışı render eder, wav yazar, istenirse ölçer (audio-report.js).
import { varsQuery } from './vars.js';
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { findChrome } from './chrome.js';

export const STEMS = ['music', 'voice', 'sfx'];

// Ses yüksekliği: dosya ölçülür (EBU R128) ve yayın düzeyine getirilir; tepeler sınırlayıcıyla -1 dB'de tutulur.
// render ve audio komutları aynı zinciri kullanır: `vithree audio` ile yazılan wav, mp4'e giren sesle aynıdır.
export function loudnessFilter(audioPath, opt = {}, log = console.log) {
  if (opt.loudness === 'off') return [];
  const target = Number(opt.loudness ?? -14);
  const m = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', audioPath, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' });
  const I = Number(/I:\s+(-?[\d.]+) LUFS(?![\s\S]*I:\s+-?[\d.]+ LUFS)/.exec(m.stderr ?? '')?.[1]);
  if (!(Number.isFinite(I) && Number.isFinite(target) && I > -60)) return [];
  const gain = Math.max(-20, Math.min(14, target - I));
  log(`▸ audio: ${I.toFixed(1)} LUFS → ${(I + gain).toFixed(1)} LUFS (${gain >= 0 ? '+' : ''}${gain.toFixed(1)} dB)`);
  // Sınırlayıcı 4 kat örneklemede çalışır: örnekler arasındaki tepeler (gerçek tepe) de -1 dB'nin altında kalır.
  return ['-af', `volume=${gain.toFixed(2)}dB,aresample=192000,alimiter=limit=0.88:attack=5:release=80:level=false,aresample=48000`];
}

/** Boş bir sayfa açar (vite + başsız Chrome), fn(page, server) bitince ikisini de kapatır. */
export async function withPage(root, fn) {
  const { createServer } = await import('vite');
  const puppeteer = (await import('puppeteer-core')).default;
  const { withDepsLock } = await import('./deps-lock.js');
  const server = await withDepsLock(root, async () => { const v = await createServer({ root, logLevel: 'silent', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } }); await v.listen(); return v; }); // yüklenemeyen modülü sayfa söyler; sebebini explainModule bulur (cli/compositions.js)
  const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, protocolTimeout: 0 });
  try {
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.error('[page error]', e.message));
    page.on('error', (e) => { console.error(`✖ the browser tab stopped (${e.message}): the sound of this film may need more memory than this machine has free`); process.exit(1); }); // çöken sekmenin çağrısı hiç dönmez: komut iletisiz beklerdi
    page.on('console', (m) => ['error', 'warn'].includes(m.type()) && !/^Failed to load resource/.test(m.text()) && console.error(`[browser ${m.type()}]`, m.text()));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/render.html${varsQuery().replace('&', '?')}`, { timeout: 180000 }); // yavaş makinede 30 s yetmez (bkz. cli/vithree.js PAGE_LOAD_MS)
    return await fn(page, server);
  } finally { await browser.close(); await server.close(); }
}

/**
 * Bir kompozisyonun sesini render eder. stem: null (miks: motorun çıktısı) ya da 'music' | 'voice' | 'sfx' (ham kanal).
 * Dönen: { wav, scale, bpm, fps, frames, mastering, lines, voices } · scale: 16 bite sığsın diye ham kanala uygulanan çarpan.
 */
export async function renderSound(page, id, stem = null, { bare = false } = {}) {
  const r = await page.evaluate(async (id, stem, bare) => {
    const { loadComposition, problemText } = await import('/src/registry.js');
    const { renderAudio, encodeWav } = await import('/src/core/audio.js');
    const found = await loadComposition(id), c = found.comp;
    if (!c) return { problem: problemText(id, found) };
    if (!c.audio) return { silent: true };
    const { buffer, mastering, lines, files } = await renderAudio(c, stem ? { stem, raw: true, bare } : {});
    let peak = 0;
    for (let k = 0; k < buffer.numberOfChannels; k++) for (const v of buffer.getChannelData(k)) peak = Math.max(peak, Math.abs(v));
    const scale = peak > 0.99 ? 0.99 / peak : 1;
    if (scale < 1) for (let k = 0; k < buffer.numberOfChannels; k++) { const d = buffer.getChannelData(k); for (let i = 0; i < d.length; i++) d[i] *= scale; }
    const bytes = new Uint8Array(encodeWav(buffer));
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return { wav: btoa(bin), scale, bpm: c.bpm ?? null, fps: c.fps, frames: c.durationInFrames, mastering, lines, built: !!(c.screenplay || c.promo), musicFile: files.some((f) => /\/films\/music\//.test(f)), voices: c.screenplay?.voices ?? null };
  }, id, stem, bare);
  if (r.problem) throw new Error(r.problem);
  return r.silent ? null : { ...r, wav: Buffer.from(r.wav, 'base64') };
}

/** Motorun çıktısını mp4'e giren sese çevirir (yükseklik + sınırlayıcı). Dönen: uygulanan kazanç (dB) ya da null. */
export function masterWav(wav, out, opt = {}) {
  const tmp = resolve(tmpdir(), `vithree-${process.pid}-audio.wav`);
  writeFileSync(tmp, wav);
  try {
    const filter = loudnessFilter(tmp, opt, () => {});
    if (!filter.length) { writeFileSync(out, wav); return null; }
    const ff = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, ...filter, '-c:a', 'pcm_s16le', out], { encoding: 'utf8' });
    if (ff.status !== 0) throw new Error(`ffmpeg failed: ${ff.stderr ?? ff.error?.message}`);
    return Number(/volume=(-?[\d.]+)dB/.exec(filter[1])[1]);
  } finally { rmSync(tmp, { force: true }); }
}

/** Kaydı olmayan ve hiçbir repliğe uymayan kayıtlar: film() derlerken bulur, komutlar bu satırlarla bildirir. */
export function voiceNotes(voices) {
  if (!voices) return [];
  const list = (a, n = 8) => a.slice(0, n).map((l) => `${l.id} "${l.text.length > 40 ? `${l.text.slice(0, 39)}…` : l.text}"`).join(', ') + (a.length > n ? `, … (${a.length - n} more)` : '');
  const s = (a, one, many) => `${a.length} ${a.length === 1 ? one : many}`, out = [];
  if (voices.missing?.length) out.push(`${s(voices.missing, 'line has no recording and uses', 'lines have no recording and use')} the synthesized voice: ${list(voices.missing)}`);
  if (voices.changed?.length) out.push(`${s(voices.changed, 'line was', 'lines were')} edited after the recording (the old take still plays): ${voices.changed.map((l) => `${l.id} "${l.text}" (recorded: "${l.recorded}")`).join(', ')}`);
  if (voices.unused?.length) out.push(`${s(voices.unused, 'recording matches', 'recordings match')} no line: ${list(voices.unused)}`);
  return out;
}

/**
 * vithree audio <kompozisyon…> [--out out/%s.wav] [--stem music|voice|sfx|all] [--loudness -14|off] [--report [klasör]]
 * Yalnızca sesi üretir: kare çizilmez, kompozisyonun sahnesi kurulmaz. --loudness off motorun ham çıktısını (tepe
 * normalizasyonundan sonra) yazar; varsayılan, mp4'e giren sesin aynısıdır. --stem: yalnızca o kanal (ham, normalizasyonsuz).
 */
export async function audioCommand(ids, opt, { root, project }) {
  if (opt.report) {
    const { reportCompositions } = await import('./audio-report.js');
    return reportCompositions(ids, { root, outDir: resolve(project, typeof opt.report === 'string' ? opt.report : 'out/audio-report'), opt });
  }
  if (typeof opt.stem === 'string' && opt.stem !== 'all' && !STEMS.includes(opt.stem)) throw new Error(`Unknown stem "${opt.stem}" (known: ${STEMS.join(', ')}, all)`);
  const stems = opt.stem === 'all' ? [null, ...STEMS] : [opt.stem && opt.stem !== true ? opt.stem : null];
  if (ids.length * stems.length > 1 && !String(opt.out ?? '%s').includes('%s')) throw new Error('With several compositions or stems, --out needs %s for the name (e.g. --out "out/%s.wav")');
  await withPage(root, async (page) => {
    for (const id of ids) for (const stem of stems) {
      const r = await renderSound(page, id, stem);
      if (!r) { console.log(`${id}: no audio`); break; }
      const out = resolve(project, String(opt.out ?? 'out/%s.wav').replace('%s', stem ? `${id}.${stem}` : id));
      mkdirSync(dirname(out), { recursive: true });
      let gain = null;
      if (stem) writeFileSync(out, r.wav); else gain = masterWav(r.wav, out, opt);
      console.log(`${out}  (${(r.frames / r.fps).toFixed(2)} s${r.bpm ? ` · ${r.bpm} BPM` : ''}${stem ? ` · ${stem} stem, raw${r.scale < 1 ? ` (scaled ${(20 * Math.log10(r.scale)).toFixed(1)} dB to fit 16 bits)` : ''}` : `${r.mastering?.reduced ? ` · peaks limited ${r.mastering.reduced.toFixed(1)} dB` : ''}${gain != null ? ` · gain ${gain.toFixed(2)}dB` : ' · engine output'}`})`);
      if (!stem) for (const n of voiceNotes(r.voices)) console.log(`  ⚠ ${n}`);
    }
  });
  return true;
}
