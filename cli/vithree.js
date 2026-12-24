#!/usr/bin/env node
// vithree CLI — başsız Chrome'da kareleri GPU ile çizer, ham pikselleri ffmpeg'e akıtır.
//
//   vithree render <kompozisyon> [--out out/x.mp4] [--scale 1] [--concurrency 4]
//                                [--frames 0-599] [--crf 19] [--preset medium] [--debug]
//   vithree still  <kompozisyon> --frame 120 [--out out/x.png] [--scale 1]

import { spawn, spawnSync, execFile } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { createServer as createTcpServer } from 'node:net';
import { WebSocketServer } from 'ws';
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Proje klasörü: filmler (films/), kendi kompozisyonların (compositions/) ve çıktı (out/). Depo içinde deponun kendisi;
// `npx vithree …` başka bir klasörden çağrılınca o klasör. Motor (src/, templates/) her zaman paketten gelir.
const cwd = process.cwd();
const project = process.env.VITHREE_PROJECT ? resolve(process.env.VITHREE_PROJECT) : cwd === root || cwd.startsWith(root + '/') || cwd.startsWith(root + '\\') ? root : cwd;
process.env.VITHREE_PROJECT = project;
const RUN = project === root ? 'npm run' : 'npx vithree'; // önerilen komutların öneki

function parseArgs(argv) {
  const pos = [], opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      opt[k] = v ?? (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true);
    } else pos.push(a);
  }
  return { pos, opt };
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean);
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error('Chrome not found. Set the CHROME_PATH environment variable.');
  return found;
}

/** Kareler sırasız gelir (paralel sekmeler); ffmpeg'e sırayla yazılır, öne kaçan sekme bekletilir. */
class OrderedSink {
  constructor(stream, first, window) {
    Object.assign(this, { stream, next: first, window, pending: new Map(), waiting: [], written: 0, blocked: 0 });
    this.chain = Promise.resolve();
  }
  push(i, buf) {
    this.pending.set(i, buf);
    this.chain = this.chain.then(() => this.flush());
    return new Promise((res) => {
      this.waiting.push({ i, res });
      this.release();
    });
  }
  async flush() {
    while (this.pending.has(this.next)) {
      const buf = this.pending.get(this.next);
      this.pending.delete(this.next);
      if (!this.stream.write(buf)) {
        // ffmpeg yetişemiyor: tampon boşalana kadar beklenir (--debug bu süreyi "encoder" satırında gösterir)
        const t = performance.now();
        await new Promise((r) => this.stream.once('drain', r));
        this.blocked += performance.now() - t;
      }
      this.next++;
      this.written++;
      this.onProgress?.(this.written);
    }
    this.release();
  }
  release() {
    this.waiting = this.waiting.filter((w) => (w.i < this.next + this.window ? (w.res(), false) : true));
  }
}

/**
 * Tarayıcıyı kapatır. Bu noktada çıktı diske yazılmıştır; Chrome'un sekmeleri kibarca yıkması beklenmez
 * (çizilen kare başına ~40 ms tutuyor: 700 karelik bir filmde yarım dakika). Süreç ağacı doğrudan sonlandırılır,
 * puppeteer'ın kendi son çaresi gibi; geçici profil klasörünü puppeteer süreç çıkışında yine kendisi siler.
 */
async function closeBrowser(browser) {
  const proc = browser.process();
  if (proc?.pid && proc.exitCode === null && proc.signalCode === null) {
    const gone = new Promise((r) => proc.once('exit', r));
    try {
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
      else process.kill(-proc.pid, 'SIGKILL'); // puppeteer Chrome'u kendi süreç grubunda başlatır
    } catch {
      try { proc.kill('SIGKILL'); } catch { /* süreç zaten gitmiş */ }
    }
    await Promise.race([gone, new Promise((r) => setTimeout(r, 3000))]);
  }
  await browser.close().catch(() => {});
}

/**
 * Kareler ffmpeg'e nasıl akacak: yerel bir TCP bağlantısı (varsayılan) ya da stdin borusu.
 * Çocuk sürecin stdin borusunun çekirdek tamponu küçüktür (macOS'ta 8 KB): 8 MB'lık bir kare binlerce küçük
 * yazmaya bölünür ve her biri ffmpeg'in okumasını bekler. TCP'de tampon megabaytlarla ölçülür.
 * ffmpeg ağ desteği olmadan derlenmişse ya da VITHREE_FEED=stdin verilmişse boru kullanılır.
 */
function ffmpegHasTcp() {
  if (process.env.VITHREE_FEED === 'stdin') return Promise.resolve(false);
  return new Promise((res) => execFile('ffmpeg', ['-hide_banner', '-protocols'], (err, stdout) => res(!err && /^\s*tcp\s*$/m.test(String(stdout).split('Output:')[0]))));
}

// vithree new <ad>: senaryo şablonundan yeni bir film (ya da --blank ile boş bir kompozisyon) oluşturur.
async function scaffold(name, opt) {
  const { mkdir, writeFile, access } = await import('node:fs/promises');
  if (!name || !/^[a-z0-9][a-z0-9-]*$/.test(name)) { console.error('Usage: vithree new <name>   (lowercase letters, digits and dashes)'); process.exit(1); }
  const dir = resolve(project, project === root ? 'src/compositions' : 'compositions', name), file = resolve(dir, 'index.js');
  if (await access(file).then(() => true, () => false)) { console.error(`✖ ${file} already exists`); process.exit(1); }
  const title = name.replace(/-/g, ' ').toUpperCase();
  const screenplay = `// ${name} — a film written as a screenplay. Edit the cast and the script, then:
//   npm run dev               preview
//   npm run render ${name}
import { film } from 'vithree/kit';

export default film({
  id: '${name}',
  set: 'meadow',                 // 'meadow' | 'night' | 'studio' | 'beach' | 'world'
  music: 'playful',              // 'playful' | 'gentle' | 'upbeat' | 'sad' | 'tense' | false
  cast: {
    mia: { kind: 'critter', color: '#ff9ec2', at: [-4, 0] },
    rob: { kind: 'robot', color: '#2ec4b6', at: [1.4, 0] },
  },
  // Each step lasts as long as its longest action (or \`for\` seconds). Actions in one step start together.
  script: [
    { shot: 'wide', title: '${title}', for: 2.4 },
    { shot: 'full:mia', mia: ['walk', { to: [-0.5, 0] }] },
    { shot: 'two', mia: ['look', 'rob'], rob: ['look', 'mia'], for: 0.5 },
    { mia: ['say', 'Hello there!'] },
    { shot: 'close:rob', rob: ['say', 'Hello! Nice to meet you.'] },
    { shot: 'wide', mia: 'cheer', rob: 'wave' },
  ],
});
`;
  const blank = `import * as THREE from 'three';
import { defineComposition, interpolate, spring, Easing } from 'vithree';

export default defineComposition({
  id: '${name}', width: 1920, height: 1080, fps: 30, durationInFrames: 150,

  setup({ renderer, width, height, fps }) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#101428');
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.z = 6;
    const cube = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshNormalMaterial());
    scene.add(cube);

    return {
      // Pure function of the frame: no clocks, no Math.random(), no state between frames.
      render({ frame }) {
        cube.scale.setScalar(spring({ frame, fps, stiffness: 120, damping: 9 }));
        cube.rotation.y = interpolate(frame, [0, 150], [0, Math.PI * 2], { easing: Easing.inOutCubic });
        renderer.render(scene, camera);
      },
    };
  },
});
`;
  if (opt.template) {
    // Şablondan reklam / sosyal medya videosu: templates/<şablon>.json → films/<ad>.json
    const { readFile, readdir } = await import('node:fs/promises');
    const list = (await readdir(resolve(root, 'templates'))).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
    if (!list.includes(String(opt.template))) { console.error(`✖ Unknown template "${opt.template}". Available: ${list.join(', ')}`); process.exit(1); }
    const jf = resolve(project, 'films', `${name}.json`);
    if (await access(jf).then(() => true, () => false)) { console.error(`✖ ${jf} already exists`); process.exit(1); }
    await mkdir(resolve(project, 'films'), { recursive: true });
    const spec = JSON.parse(await readFile(resolve(root, 'templates', `${opt.template}.json`), 'utf8'));
    if (typeof opt.format === 'string') { delete spec.formats; spec.format = opt.format; }
    if (spec.$schema && project !== root) spec.$schema = '../node_modules/vithree/docs/promo.schema.json';
    await writeFile(jf, JSON.stringify(spec, null, 2) + '\n');
    console.log(`✔ films/${name}.json  (template: ${opt.template})\n\n  Edit the brand, product and text, then:\n  ${RUN} dev                 preview in the studio\n  ${RUN} render ${name}\n`);
    return;
  }
  if (opt.json) {
    // Kod yazmadan film: films/<ad>.json
    const jf = resolve(project, 'films', `${name}.json`);
    if (await access(jf).then(() => true, () => false)) { console.error(`✖ ${jf} already exists`); process.exit(1); }
    await mkdir(resolve(project, 'films'), { recursive: true });
    await writeFile(jf, JSON.stringify({
      $schema: project === root ? '../docs/screenplay.schema.json' : '../node_modules/vithree/docs/screenplay.schema.json', set: 'meadow', music: 'playful',
      cast: { mia: { kind: 'critter', color: '#ff9ec2', at: [-4, 0] }, rob: { kind: 'robot', color: '#2ec4b6', at: [1.4, 0] } },
      script: [
        { shot: 'wide', title, for: 2.4 },
        { shot: 'full:mia', mia: ['walk', { to: [-0.5, 0], then: 'rob' }] },
        { shot: 'two', mia: ['say', 'Hello there!'], rob: ['look', 'mia'] },
        { shot: 'close:rob', rob: ['say', 'Hello! Nice to meet you.'] },
        { shot: 'wide', mia: 'cheer', rob: 'wave' },
      ],
    }, null, 2) + '\n');
    console.log(`✔ films/${name}.json\n\n  ${RUN} dev                 preview in the studio\n  ${RUN} render ${name}\n`);
    return;
  }
  await mkdir(dir, { recursive: true });
  await writeFile(file, opt.blank ? blank : screenplay);
  console.log(`✔ ${project === root ? 'src/compositions' : 'compositions'}/${name}/index.js\n\n  ${RUN} dev                 preview in the studio\n  ${RUN} render ${name}\n`);
}

// Ses yüksekliği: dosya ölçülür (EBU R128) ve yayın düzeyine getirilir; tepeler sınırlayıcıyla -1 dB'de tutulur.
// render ve audio komutları aynı zinciri kullanır: `vithree audio` ile yazılan wav, mp4'e giren sesle aynıdır.
function loudnessFilter(audioPath, opt, log = console.log) {
  if (opt.loudness === 'off') return [];
  const target = Number(opt.loudness ?? -14);
  const m = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', audioPath, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' });
  const I = Number(/I:\s+(-?[\d.]+) LUFS(?![\s\S]*I:\s+-?[\d.]+ LUFS)/.exec(m.stderr ?? '')?.[1]);
  if (!(Number.isFinite(I) && Number.isFinite(target) && I > -60)) return [];
  const gain = Math.max(-20, Math.min(14, target - I));
  log(`▸ audio: ${I.toFixed(1)} LUFS → ${(I + gain).toFixed(1)} LUFS (${gain >= 0 ? '+' : ''}${gain.toFixed(1)} dB)`);
  return ['-af', `volume=${gain.toFixed(2)}dB,alimiter=limit=0.891:attack=5:release=80:level=false`];
}

// vithree audio <kompozisyon…> [--out out/%s.wav] [--stem music|voice|sfx|all] [--loudness -14|off]
// Yalnızca sesi üretir: kare çizilmez, kompozisyonun sahnesi kurulmaz. --loudness off motorun ham çıktısını (tepe
// normalizasyonundan sonra) yazar; varsayılan, mp4'e giren sesin aynısıdır. --stem: yalnızca o kanal (ham, normalizasyonsuz).
async function audioCommand(ids, opt) {
  const stems = opt.stem === 'all' ? [null, 'music', 'voice', 'sfx'] : [opt.stem && opt.stem !== true ? opt.stem : null];
  const server = await createServer({ root, logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } });
  await server.listen();
  const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, protocolTimeout: 0 });
  let bad = null;
  try {
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.error('[page error]', e.message));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/render.html?comp=hello&scale=0.1`);
    for (const id of ids) for (const stem of stems) {
      const r = await page.evaluate(async (id, stem) => {
        const { compositions } = await import('/src/compositions/index.js');
        const { renderAudio, encodeWav } = await import('/src/core/index.js');
        const c = compositions[id];
        if (!c) return { missing: Object.keys(compositions) };
        if (!c.audio) return { silent: true };
        const { buffer, mastering } = await renderAudio(c, stem ? { stem, raw: true } : {});
        const bytes = new Uint8Array(encodeWav(buffer));
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        return { wav: btoa(bin), bpm: c.bpm ?? null, fps: c.fps, frames: c.durationInFrames, mastering };
      }, id, stem);
      if (r.missing) { bad = `No such composition: ${id} (available: ${r.missing.join(', ')})`; break; }
      if (r.silent) { console.log(`${id}: no audio`); break; }
      const name = stem ? `${id}.${stem}` : id;
      const out = resolve(project, String(opt.out ?? 'out/%s.wav').replace('%s', name));
      if (ids.length * stems.length > 1 && !String(opt.out ?? '%s').includes('%s')) { bad = 'With several compositions or stems, --out needs %s for the name (e.g. --out "out/%s.wav")'; break; }
      mkdirSync(dirname(out), { recursive: true });
      const wav = Buffer.from(r.wav, 'base64'), tmp = resolve(tmpdir(), `vithree-${process.pid}.wav`);
      writeFileSync(tmp, wav);
      const filter = stem ? [] : loudnessFilter(tmp, opt, () => {});
      const ff = filter.length ? spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, ...filter, '-c:a', 'pcm_s16le', out], { encoding: 'utf8' }) : null;
      if (!ff) writeFileSync(out, wav);
      rmSync(tmp, { force: true });
      if (ff && ff.status !== 0) { bad = `ffmpeg failed: ${ff.stderr}`; break; }
      console.log(`${out}  (${(r.frames / r.fps).toFixed(2)} s${r.bpm ? ` · ${r.bpm} BPM` : ''}${stem ? ` · ${stem} stem, raw` : `${r.mastering?.reduced ? ` · peaks limited ${r.mastering.reduced.toFixed(1)} dB` : ''}${filter.length ? ` · ${filter[1].split(',')[0].replace('volume=', 'gain ')}` : ' · engine output'}`})`);
    }
  } finally { await browser.close(); await server.close(); }
  if (bad) { console.error(`✖ ${bad}`); process.exit(1); }
}

async function main() {
  const { pos, opt } = parseArgs(process.argv.slice(2));
  const [cmd, compId = 'showreel'] = pos;
  if (cmd === 'new') return scaffold(pos[1], opt);
  if (cmd === 'tempo') {
    if (!pos[1]) { console.error('Usage: vithree tempo <audio file>'); process.exit(1); }
    const { tempo } = await import('./tempo.js');
    const r = tempo(resolve(process.cwd(), pos[1]));
    console.log(`${r.bpm} BPM · first beat at ${r.offset} s · ${r.duration} s analysed\n  "music": { "file": "${pos[1].split('/').pop()}", "bpm": ${Math.round(r.bpm * 100) / 100}, "offset": ${r.offset} }`);
    process.exit(0);
  }
  if (cmd === 'audio') {
    if (!pos[1]) { console.error('Usage: vithree audio <composition…> [--out "out/%s.wav"] [--stem music|voice|sfx|all] [--loudness -14|off]'); process.exit(1); }
    await audioCommand(pos.slice(1), opt);
    process.exit(0);
  }
  if (cmd === 'sheet') {
    // Kontak sayfası: filmin tamamı tek görselde. Küçük bir taslak render edilir, ffmpeg kareleri döşer.
    if (!pos[1]) { console.error('Usage: vithree sheet <composition> [--every 1] [--cols 6] [--width 480] [--out out/<id>-sheet.png]'); process.exit(1); }
    const every = Math.max(0.05, parseFloat(opt.every ?? 1)), cols = Math.max(1, parseInt(opt.cols ?? 6, 10)), width = Math.max(64, parseInt(opt.width ?? 480, 10));
    const out = resolve(process.cwd(), opt.out ?? `out/${pos[1]}-sheet.png`);
    const draft = resolve(tmpdir(), `vithree-sheet-${process.pid}.mp4`);
    mkdirSync(dirname(out), { recursive: true });
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), 'render', pos[1], '--scale', String(opt.scale ?? 0.25), '--out', draft], { stdio: ['ignore', 'ignore', 'inherit'], env: process.env });
    if (r.status !== 0) process.exit(r.status ?? 1);
    const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', draft], { encoding: 'utf8' });
    const count = Math.max(1, Math.ceil(parseFloat(probe.stdout) / every)), rows = Math.ceil(count / cols);
    const f = spawnSync('ffmpeg', ['-y', '-v', 'error', '-i', draft, '-vf', `fps=1/${every},scale=${width}:-2,tile=${cols}x${rows}`, '-frames:v', '1', out], { stdio: 'inherit' });
    rmSync(draft, { force: true });
    if (f.status !== 0) process.exit(f.status ?? 1);
    console.log(`✔ ${out}  (${count} frames, one every ${every} s, ${cols} per row)`);
    process.exit(0);
  }
  if (cmd === 'info') {
    if (!pos[1]) { console.error('Usage: vithree info <composition>'); process.exit(1); }
    // Kompozisyonu tarayıcıda derleyip süresini ve (senaryoysa adım adım, reklamsa sahne sahne) zaman çizelgesini yazar.
    const server = await createServer({ root, logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } });
    await server.listen();
    const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true });
    let info;
    try {
      const page = await browser.newPage();
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/render.html?comp=hello&scale=0.1`);
      info = await page.evaluate(async (id) => {
        const { compositions } = await import('/src/compositions/index.js');
        const c = compositions[id];
        if (!c) return { missing: Object.keys(compositions) };
        const out = { id: c.id, width: c.width, height: c.height, fps: c.fps, frames: c.durationInFrames, bpm: c.bpm ?? null, steps: c.screenplay?.steps ?? null, scenes: c.screenplay?.scenes.length ?? 0 };
        if (c.promo) {
          // Reklam: her sahnenin türü, zamanı, etkin olduğu kareler ve ekrandaki ana yazısı. Son sahne kapanışa kadar ekranda kalır.
          const one = (v) => [].concat(v ?? []).filter((x) => x != null && x !== '').join(' / ');
          const what = (b) => (b.type === 'text' ? one(b.lines) : b.type === 'stat' ? [b.value, b.label].filter(Boolean).join(' · ') : b.type === 'quote' ? `“${b.quote ?? ''}”${b.author ? ` — ${b.author}` : ''}`
            : b.type === 'countdown' ? [b.values.join(' · '), b.label].filter(Boolean).join('  ') : b.type === 'compare' ? `${one(b.before.title) || one(b.before.label) || 'before'} → ${one(b.after.title) || one(b.after.label) || 'after'}`
            : one(b.title) || one(b.callout) || one(b.body) || one(b.tagline) || one(b.button)) || '';
          const B = c.promo.blocks, first = (t) => Math.ceil(t * c.fps - 1e-6);
          out.promo = { scenes: B.map((b, i) => ({ index: i + 1, type: b.type, t: b.t0, t1: b.t1, frames: [first(b.t0), i === B.length - 1 ? c.durationInFrames - 1 : first(b.t1) - 1], label: String(what(b)) })) };
        }
        return out;
      }, pos[1]);
    } finally { await browser.close(); await server.close(); }
    if (info.missing) { console.error(`✖ No such composition: ${pos[1]} (available: ${info.missing.join(', ')})`); process.exit(1); }
    if (opt.json) { console.log(JSON.stringify(info, null, 2)); process.exit(0); }
    console.log(`${info.id}: ${info.width}×${info.height} @ ${info.fps} fps · ${info.frames} frames · ${(info.frames / info.fps).toFixed(2)} s${info.bpm ? ` · ${info.bpm} BPM` : ''}`);
    if (info.steps) {
      console.log(`\n  step   time      frames       shot                what`);
      for (const st of info.steps) {
        const f0 = Math.ceil(st.t * info.fps - 1e-6), f1 = Math.ceil(st.t1 * info.fps - 1e-6) - 1; // adımın gerçekten etkin olduğu ilk ve son kare (stüdyoyla aynı)
        const tag = info.scenes > 1 ? `${st.scene}.${st.index}` : String(st.index);
        console.log(`  ${tag.padEnd(5)}  ${st.t.toFixed(2).padStart(6)} s  ${`${f0}–${f1}`.padEnd(11)}  ${(st.shot ?? '').padEnd(18)}  ${st.label}`);
      }
      console.log(`\n  A good still per step is the middle of its frame range.`);
    }
    if (info.promo) {
      console.log(`\n  scene  time      frames       type        what`);
      for (const sc of info.promo.scenes) console.log(`  ${String(sc.index).padEnd(5)}  ${sc.t.toFixed(2).padStart(6)} s  ${sc.frames.join('–').padEnd(11)}  ${sc.type.padEnd(10)}  ${sc.label.length > 60 ? sc.label.slice(0, 59) + '…' : sc.label}`);
      console.log(`\n  A good still per scene is the middle of its frame range.`);
    }
    process.exit(0);
  }
  if (cmd === 'voice') {
    if (!pos[1]) { console.error('Usage: vithree voice <film> [--provider elevenlabs|say] [--force]'); process.exit(1); }
    const { voice } = await import('./voice.js');
    // Senaryoyu tarayıcıda derleyip replikleri okur (filmler tarayıcı modülleridir).
    const readScreenplay = async (id) => {
      const server = await createServer({ root, logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } });
      await server.listen();
      const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true });
      try {
        const page = await browser.newPage();
        await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/render.html?comp=hello&scale=0.1`);
        return await page.evaluate(async (id) => {
          const { compositions } = await import('/src/compositions/index.js');
          const sp = compositions[id]?.screenplay;
          if (!sp) return null;
          const out = new Map();
          for (const C of sp.scenes) for (const n of C.names) {
            const a = C.actors[n];
            if (!out.has(n)) out.set(n, { name: n, kind: a.spec.kind, voice: a.spec.voice ?? null, lines: [] });
            for (const l of a.lines) if (!out.get(n).lines.includes(l.text)) out.get(n).lines.push(l.text);
          }
          // Anlatıcı da bir sestir: replikleri "narrator" adıyla kaydedilir (film.js ses bankasında bu adla arar).
          for (const C of sp.scenes) for (const l of C.narration ?? []) {
            if (!out.has('narrator')) out.set('narrator', { name: 'narrator', kind: 'narrator', voice: sp.narrator ?? null, lines: [] });
            const text = l.text ?? l; if (typeof text === 'string' && !out.get('narrator').lines.includes(text)) out.get('narrator').lines.push(text);
          }
          return [...out.values()];
        }, id);
      } finally { await browser.close(); await server.close(); }
    };
    try { await voice({ root: project, id: pos[1], opt, readScreenplay }); } catch (e) { console.error(`✖ ${e.message}`); process.exit(1); }
    process.exit(0);
  }
  if (cmd === 'dev') { // stüdyo: tarayıcıda önizleme
    const server = await createServer({ root, server: { open: opt.open !== 'false' } });
    await server.listen();
    server.printUrls();
    await new Promise(() => {});
  }
  if (!['render', 'still'].includes(cmd)) {
    console.log('Usage:\n  vithree dev                           preview in the studio\n  vithree new <name> [--json | --template <t>]\n  vithree info <composition> [--json]   length and the timeline: step by step for screenplays, scene by scene for ads\n  vithree tempo <audio file>   measure BPM and the first beat of a track\n  vithree voice <film> [--provider elevenlabs|say] [--force]  record the dialogue with a TTS voice\n  vithree new <name> [--template product-launch|reel|app-promo|sale|testimonial|event|countdown|before-after|logo-sting|carousel|feature-tour|unboxing|comparison|price-drop|premium] [--format wide|square|portrait|reel]\n  vithree new <name> [--json|--blank]  create a film: screenplay in JS (default), in JSON, or a blank composition\n  vithree render <composition> [--out f.mp4] [--scale 1] [--concurrency 4] [--frames a-b] [--crf 19] [--preset medium] [--debug]\n      --scale 0.5 is a quick draft · --debug prints where the time went\n      VITHREE_GL=software renders without a GPU · VITHREE_FEED=stdin pipes frames to ffmpeg through stdin instead of a local TCP socket\n  vithree still <composition> --frame N [--out f.png] [--scale 1]\n  vithree sheet <composition> [--every 1] [--cols 6]   the whole film in one image: a contact sheet, one frame per second\n  vithree audio <composition…> [--out "out/%s.wav"] [--stem music|voice|sfx|all] [--loudness -14|off]   the soundtrack alone, as it goes into the mp4');
    process.exit(cmd ? 1 : 0);
  }
  const scale = parseFloat(opt.scale ?? 1);
  let sink = null, audioPath = null, onDone = null;
  const tStart = Date.now();
  const tcpFeed = cmd === 'render' ? ffmpegHasTcp() : null; // sekmeler ısınırken sorulur

  const server = await createServer({
    root,
    logLevel: 'error',
    server: { port: 0, host: '127.0.0.1', hmr: false, watch: null },
  });
  await server.listen();
  const { port } = server.httpServer.address();

  // Kareler WebSocket ile gelir: önce metin başlık ("frame 120" / "audio"), ardından ikili gövde.
  // Yanıt ("ok") kare sıraya alınınca döner; sekme bir sonraki kareyi ancak o zaman çizer.
  const receiver = new WebSocketServer({ host: '127.0.0.1', port: 0, maxPayload: 1 << 30 });
  await new Promise((r) => receiver.once('listening', r));
  receiver.on('connection', (ws) => {
    let head = null;
    ws.on('message', async (data, isBinary) => {
      if (!isBinary) {
        head = data.toString().split(' ');
        if (head[0] === 'done') onDone?.(JSON.parse(head.slice(1).join(' ')));
        return;
      }
      if (head[0] === 'frame') await sink.push(+head[1], data);
      else {
        audioPath = resolve(tmpdir(), `vithree-${process.pid}.wav`);
        writeFileSync(audioPath, data);
      }
      ws.send('ok');
    });
  });
  const sinkUrl = `ws://127.0.0.1:${receiver.address().port}`;
  const url = `http://127.0.0.1:${port}/render.html?comp=${compId}&scale=${scale}&sink=${encodeURIComponent(sinkUrl)}`;

  const browser = await puppeteer.launch({
    executablePath: findChrome(),
    headless: true,
    protocolTimeout: 0, // uzun render'larda evaluate çağrısı dakikalarca sürer
    args: [
      '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl',
      // GPU'suz makinelerde (CI, sunucu) yazılımsal GL: VITHREE_GL=software
      ...(process.env.VITHREE_GL === 'software' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
        : process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-angle=default']),
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
      '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars', '--mute-audio',
    ],
  });

  const openPage = async () => {
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.error('\n[page error]', e.message));
    page.on('console', (m) => ['error', 'warn'].includes(m.type()) && console.error(`\n[browser ${m.type()}]`, m.text()));
    await page.goto(url, { waitUntil: 'load' });
    const info = await page.evaluate(() => window.__vithree.ready);
    return { page, info };
  };

  try {
    if (cmd === 'still') {
      // --frame 120  ya da  --frame 0,60,120 (çoklu karede --out içinde %d kullanın)
      const frames = String(opt.frame ?? 0).split(',').map((f) => parseInt(f, 10));
      const { page } = await openPage();
      for (const frame of frames) {
        const out = resolve(project, (opt.out ?? `out/${compId}-%d.png`).replace('%d', frame));
        mkdirSync(dirname(out), { recursive: true });
        const dataUrl = await page.evaluate((f) => window.__vithree.still(f), frame);
        writeFileSync(out, Buffer.from(dataUrl.split(',')[1], 'base64'));
        console.log(out);
      }
      return;
    }

    const t0 = Date.now();
    let concurrency = Math.max(1, parseInt(opt.concurrency ?? 4, 10));
    process.stdout.write(`▸ ${concurrency} tabs warming up (shader compilation + audio synthesis)…`);
    // Video klibi kullanan kompozisyonlar (loadClip) yalnızca öndeki sekmede kare çözebilir: tek sekmeyle render edilir.
    const workers = [await openPage()];
    if (workers[0].info.serial) concurrency = 1;
    else workers.push(...await Promise.all(Array.from({ length: concurrency - 1 }, openPage)));
    // puppeteer her sekmede DevTools'un Network alanını açar; açıkken Chrome, giden her WebSocket iletisini
    // (yani her kareyi, base64 olarak) DevTools bağlantısından Node'a da yollar. Sayfa yüklendikten sonra bu
    // bildirimler gereksizdir; kapatınca tam boyutta render hızı ölçümlerde 1,6 katına çıktı. _client() puppeteer'ın
    // iç arayüzüdür: bulunamazsa render yine çalışır, yalnızca yavaş yoldan (--debug hangisi olduğunu yazar).
    const quiet = (await Promise.all(workers.map(({ page }) => Promise.resolve().then(() => page._client().send('Network.disable')).then(() => true, () => false)))).every(Boolean);
    const tReady = Date.now();
    const info = workers[0].info;
    const [first, last] = opt.frames ? String(opt.frames).split('-').map(Number) : [0, info.durationInFrames - 1];
    const total = last - first + 1;
    const out = resolve(project, opt.out ?? `out/${compId}.mp4`);
    mkdirSync(dirname(out), { recursive: true });
    console.log(` done\n▸ ${info.id}: ${info.width}×${info.height} @ ${info.fps}fps, ${total} frames · GPU: ${info.gpu}`);

    const withAudio = info.hasAudio && !opt.frames && opt.audio !== 'false';
    if (withAudio) await workers[0].page.evaluate(() => window.__vithree.sendAudio());

    // Ses yüksekliği: film ölçülür (EBU R128) ve yayın düzeyine getirilir; tepeler sınırlayıcıyla -1 dB'de tutulur.
    //   --loudness -14 (varsayılan, LUFS) · --loudness off
    const audioFilter = withAudio ? loudnessFilter(audioPath, opt) : [];

    const feed = (await tcpFeed) ? createTcpServer() : null;
    if (feed) await new Promise((res, rej) => feed.once('error', rej).listen(0, '127.0.0.1', res));
    const ff = spawn(
      'ffmpeg',
      [
        '-y', '-loglevel', 'error',
        '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${info.width}x${info.height}`, '-framerate', String(info.fps), '-i', feed ? `tcp://127.0.0.1:${feed.address().port}` : 'pipe:0',
        ...(withAudio ? ['-i', audioPath] : []),
        '-vf', 'vflip,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
        '-c:v', 'libx264', '-preset', opt.preset ?? 'medium', '-crf', String(opt.crf ?? 19),
        '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv',
        ...(withAudio ? [...audioFilter, '-c:a', 'aac', '-b:a', '256k', '-shortest'] : []),
        '-movflags', '+faststart', out,
      ],
      { stdio: [feed ? 'ignore' : 'pipe', 'inherit', 'inherit'] },
    );
    const ffDone = new Promise((res, rej) => {
      ff.on('error', (e) => rej(new Error(`ffmpeg could not be started (${e.message})`)));
      ff.on('close', (c) => (c === 0 ? res() : rej(new Error(`ffmpeg exited with code ${c}`))));
    });
    ffDone.catch(() => {}); // hata, aşağıda beklendiği yerde ele alınır
    // TCP'de ffmpeg bağlanana kadar beklenir; bağlanamadan çıkarsa (ör. geçersiz --preset) hatası hemen görünür.
    const ffIn = feed ? await Promise.race([new Promise((res) => feed.once('connection', res)), ffDone.then(() => { throw new Error('ffmpeg exited before reading any frame'); })]) : ff.stdin;
    feed?.close(); // tek bağlantı yeter
    ffIn.on('error', () => {}); // ffmpeg erken çıkarsa yazma hatası değil, ffmpeg'in çıkış kodu bildirilir

    const tRender = Date.now();
    sink = new OrderedSink(ffIn, first, concurrency * 3);
    sink.onProgress = (n) => {
      if (n % 10 && n !== total) return;
      const el = (Date.now() - t0) / 1000;
      const bar = '█'.repeat(Math.round((n / total) * 30)).padEnd(30, '░');
      process.stdout.write(`\r  ${bar} ${n}/${total} frames · ${(n / el).toFixed(1)} fps `);
    };

    // Bitiş, evaluate dönüşünden değil WebSocket'ten beklenir (arka plan sekmelerinde dönüş gecikebiliyor).
    const stats = await new Promise((res, rej) => {
      const got = [];
      onDone = (s) => got.push(s) === concurrency && res(got);
      for (const [k, { page }] of workers.entries())
        page.evaluate((a) => void window.__vithree.renderFrames(a), { first, last, step: concurrency, offset: k }).catch(rej);
      for (const { page } of workers) page.on('pageerror', (e) => rej(new Error(e.message)));
      ffDone.then(() => rej(new Error('ffmpeg stopped before the last frame')), rej); // kareler biterken ffmpeg hâlâ çalışıyor olmalı
    });
    const tWorkers = Date.now();
    await sink.chain;
    const tFrames = Date.now();
    ffIn.end();
    await ffDone;
    if (opt.debug) {
      const s = (ms) => (ms / 1000).toFixed(1);
      console.log(`\n  setup: ${s(tReady - t0)} s · tabs: ${s(tWorkers - tReady)} s · frames: ${s(tFrames - t0)} s · ffmpeg close: ${s(Date.now() - tFrames)} s`);
      console.log(`  start-up (dev server + Chrome): ${s(t0 - tStart)} s · audio + loudness: ${s(tRender - tReady)} s · rendering: ${s(tWorkers - tRender)} s at ${(total / ((tWorkers - tRender) / 1000)).toFixed(1)} fps · encoder held the frame queue for ${s(sink.blocked)} s (${feed ? 'tcp' : 'stdin'} feed) · DevTools network events ${quiet ? 'off' : 'still on (slow path)'}`);
    }
    const sum = stats.reduce((a, s) => ({ draw: a.draw + s.draw, read: a.read + s.read, send: a.send + s.send, frames: a.frames + s.frames }));
    const per = (v) => (v / sum.frames).toFixed(1);
    console.log(`\n✔ ${out}  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    console.log(`  per frame avg: draw ${per(sum.draw)} ms · GPU wait+readback ${per(sum.read)} ms · transfer+encode ${per(sum.send)} ms`);
  } finally {
    await closeBrowser(browser);
    await server.close().catch(() => {});
    for (const c of receiver.clients) c.terminate();
    receiver.close();
    if (audioPath) rmSync(audioPath, { force: true });
  }
}

main().then(() => process.exit(0)).catch((e) => {
  console.error('\n✖', e.message);
  process.exit(1);
});
