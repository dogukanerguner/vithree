#!/usr/bin/env node
// vithree CLI — başsız Chrome'da kareleri GPU ile çizer, ham pikselleri ffmpeg'e akıtır.
//
//   vithree render <kompozisyon> [--out out/x.mp4] [--scale 1] [--concurrency 4]
//                                [--as mp4|webm|mov|gif]
//                                [--frames 0-599] [--crf 19] [--preset faster] [--debug]
//                                [--splice out/x.mp4 --frames a-b] [--changed]
//   vithree still  <kompozisyon> --frame 120 [--out out/x.png] [--scale 1]

import { spawn, spawnSync, execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, rmSync, renameSync } from 'node:fs';
import { formatId, allFormats } from './format.js';
import { basename, dirname, extname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { createServer as createTcpServer } from 'node:net';
import { WebSocketServer } from 'ws';
import { createServer } from 'vite';
import { buildCachePlugin } from './cache.js';
import { withDepsLock } from './deps-lock.js';
import { captionKinds, writeCaptions } from './captions.js';
import { checkFrames, checkOptions } from './options.js';
import { openBatch, treeStamp } from './batch.js';
import { dataNote, filmFile, filmVars, readVars, readData, rowNames, setVarsQuery, varsQuery, withoutOptions } from './vars.js';
import puppeteer from 'puppeteer-core';
import { findChrome, softwareGL, SOFTWARE_GL_ARGS } from './chrome.js';
import { audioCommand, loudnessFilter, voiceNotes, withPage } from './audio.js';
import { lintPage, report, stillWarning, GL_REFUSED } from './lint.js';
import { HELP, helpAll, helpFor, nextSteps } from './help.js';
import { explainModule, listCompositions, requireComposition } from './compositions.js';
import { isPromo, nearest } from '../src/kit/validate.js';
import { FORMAT_WORDS, plain } from '../src/kit/plain.js';
import { format as layout, parse as parseJSON } from '../src/studio/json-tools.js';
import { ffmpegHelp, filmArgs, goodFrame, slug, unknownCommand } from './words.js';
import { FINGERPRINT_SCALE, checkSpliceable, frameRanges, probeVideo, readSidecar, sameSound, sidecarOf, spliceVideo, toKeyframes, toRanges, writeSidecar } from './splice.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Proje klasörü: filmler (films/), kendi kompozisyonların (compositions/) ve çıktı (out/). Depo içinde deponun kendisi;
// `npx vithree …` başka bir klasörden çağrılınca o klasör. Motor (src/, templates/) her zaman paketten gelir.
const cwd = process.cwd();
// "İçinde mi?" sorusu path.relative ile sorulur: Windows'ta sürücü harfinin büyük/küçük yazımı (c:\ ile C:\) fark etmez.
const fromRoot = relative(root, cwd);
const project = process.env.VITHREE_PROJECT ? resolve(process.env.VITHREE_PROJECT) : fromRoot === '' || (!fromRoot.startsWith('..') && !isAbsolute(fromRoot)) ? root : cwd;
process.env.VITHREE_PROJECT = project;
const RUN = project === root ? 'npm run' : 'npx vithree'; // önerilen komutların öneki

// Durdurma (Ctrl+C, kill): süreç sessizce ölmez, ne olduğunu ve nasıl sürdürüleceğini söyler. Yarım dosya ve Chrome 'exit' dinleyicilerinde
// temizlenir (puppeteer'ınki ve render'ın `drop`u); burada yalnız kodlayıcı ve alt süreçler durdurulur, sonra tek satır yazılır.
const STOP = { say: null, kill: new Set(), done: false };
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => {
  if (STOP.done) return;
  STOP.done = true;
  for (const k of STOP.kill) { try { k(); } catch { /* zaten durmuş */ } }
  const line = STOP.say?.();
  if (line) console.error(`\n■ ${line}`);
  process.exit(sig === 'SIGINT' ? 130 : 143);
});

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
 * Kaç sekme? Bütün sekmeler tek GPU sürecini paylaşır: GPU'nun boğduğu sahnede ikinci sekme yalnız JavaScript'in ve okumanın beklemesini
 * örter, fazlası yalnız ısınma ve bellek harcar; JavaScript ağırsa sekme arttıkça hız artar. Isınması, kalan işten uzun sürecek sekme hiç açılmaz.
 * cost: { cpu, gpu } bir karenin süreleri (ms) · frames: çizilecek kare · warmup: ilk sekmenin ısınması (ms). ENCODE: 1080p'de kodlayıcının bir karesi (ms).
 */
function tabsFor({ cpu, gpu }, frames, warmup, ENCODE = 8) {
  const slowest = Math.max(gpu, ENCODE), tabs = Math.min(4, Math.max(2, Math.ceil((cpu + gpu + 12) / slowest)));
  return frames * (cpu + gpu + 12) < warmup ? 1 : tabs;
}

/** Render sunucusu: Vite ve kalıcı kurulum belleği (cli/cache.js). */
async function startServer(opt) {
  return withDepsLock(root, async () => { // aynı anda başlayan süreçler bağımlılıkları sırayla paketler (cli/deps-lock.js)
    const server = await createServer({
      root,
      logLevel: 'silent',
      server: { port: 0, host: '127.0.0.1', hmr: false, watch: null },
      plugins: [buildCachePlugin({ root, project, off: opt.cache === 'false' || opt['no-cache'] === true || process.env.VITHREE_CACHE === 'off' })], // kurulumun pahalı sonuçları diskte (cli/cache.js)
    });
    await server.listen();
    return server;
  });
}
/** Render'ın Chrome'u. */
const PAGE_LOAD_MS = 180000; // bir sekmenin sayfayı yüklemesi için en uzun bekleme
const launchChrome = () => puppeteer.launch({
  executablePath: findChrome(),
  headless: true,
  protocolTimeout: 0, // uzun render'larda evaluate çağrısı dakikalarca sürer
  args: [
    '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl',
    // GPU'suz makinelerde (CI, sunucu) yazılımsal GL: VITHREE_GL=software
    ...(softwareGL() ? SOFTWARE_GL_ARGS
      : process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-angle=default']),
    '--disable-breakpad', '--disable-crash-reporter', /* çöken sekmenin dökümü alınmaz: döküm sürerken süreç yaşar görünür, kurtarma o kadar gecikir */
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars', '--mute-audio',
  ],
});
/**
 * Toplu render'da (--data, --format all, birkaç film) sunucu ve Chrome bir kez açılır, her videonun süreci onlara bağlanır
 * (VITHREE_SESSION = { port, ws }): kısa videoda sürenin yarısı bu ikisini açmaya ve modülleri yeniden yüklemeye gidiyordu.
 * Bağlanan süreç sunucuyu kapatmaz; bir dosyanın hatasını açıklamak gerekirse kendi sunucusunu o an açar.
 */
const sharedServer = (session, opt) => ({
  httpServer: { address: () => ({ port: session.port }) },
  close: async () => {},
  transformRequest: async (url) => { const own = await startServer(opt); try { return await own.transformRequest(url); } finally { await own.close(); } },
});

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
  const stop = (m) => { console.error(`✖ ${m}`); process.exit(1); }, asked = name == null ? '' : String(name);
  name = slug(asked); // "My Birthday Film" → my-birthday-film
  if (!name) stop(`new needs a name for the film: ${RUN} new my-film${asked ? ` ("${asked}" has no letter a–z or digit for the file name)` : ''}; for an ad add ${RUN === 'npm run' ? '-- ' : ''}--template product-launch`);
  const ALLOWED = ['json', 'code', 'blank', 'template', 'format', 'from'], odd = opt.from == null ? Object.keys(opt).find((k) => !ALLOWED.includes(k)) : null;
  if (odd) stop(`new: there is no option --${odd}${nearest(odd, ALLOWED).length ? ` (did you mean --${nearest(odd, ALLOWED)[0]}?)` : ''}. Create the film, then write it in films/${name}.json; vithree new --help lists the options`);
  if (opt.format != null) { const f = FORMAT_WORDS[String(opt.format).toLowerCase()] ?? opt.format, all = ['wide', 'square', 'portrait', 'reel', 'story']; if (!all.includes(f)) stop(`new: --format must be ${all.slice(0, -1).join(', ')} or ${all.at(-1)}${opt.format === true ? '' : `, got "${opt.format}"`}`); opt.format = f; }
  const taken = (file) => stop(`${relative(cwd, file) || file} already exists. Choose another name, or edit that file (${RUN} dev opens the studio)`);
  const dir = resolve(project, project === root ? 'src/compositions' : 'compositions', name), file = resolve(dir, 'index.js');
  if ((opt.code || opt.blank) && await access(file).then(() => true, () => false)) taken(file);
  const title = (asked === name ? name.replace(/-/g, ' ') : asked.trim()).toUpperCase();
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
    { shot: 'wide', title: ${JSON.stringify(title)}, for: 2.4 },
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
  if (opt.from != null && !opt.template) { console.error('✖ --from fills a template: add --template website-launch (or saas-demo, app-launch, changelog)'); process.exit(1); }
  if (opt.template) {
    // Şablondan reklam / sosyal medya videosu: templates/<şablon>.json → films/<ad>.json
    const { readFile, readdir } = await import('node:fs/promises');
    const list = (await readdir(resolve(root, 'templates'))).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
    if (!list.includes(String(opt.template))) { console.error(`✖ Unknown template "${opt.template}". Available: ${list.join(', ')}`); process.exit(1); }
    const jf = resolve(project, 'films', `${name}.json`);
    if (await access(jf).then(() => true, () => false)) taken(jf);
    if (opt.from != null) { // --from <adres>: şablon, o sayfanın ekran görüntüleri, renkleri ve metinleriyle dolar
      if (opt.from === true) { console.error('✖ --from needs the address of your site, like --from http://localhost:3000'); process.exit(1); }
      try { await (await import('./capture.js')).newFrom(name, String(opt.template), process.argv.slice(3), { project, repo: project === root }); } catch (e) { console.error(`✖ ${e.message}`); process.exit(1); }
      console.log(`✔ films/${name}.json  (template: ${opt.template})\n\n  The words come from your page and are only a starting point: read them, shorten them, check the pictures. Then:\n${nextSteps(name, { run: RUN, root, project })}`);
      process.exit(0);
    }
    await mkdir(resolve(project, 'films'), { recursive: true });
    const spec = JSON.parse(await readFile(resolve(root, 'templates', `${opt.template}.json`), 'utf8'));
    if (typeof opt.format === 'string') { delete spec.formats; spec.format = opt.format; }
    if (spec.$schema && project !== root) spec.$schema = '../node_modules/vithree/docs/promo.schema.json';
    await writeFile(jf, layout(spec));
    console.log(`✔ films/${name}.json  (template: ${opt.template})\n\n  Edit the brand, product and text, then:\n${nextSteps(name, { run: RUN, root, project })}`);
    return;
  }
  if (!opt.code && !opt.blank) {
    // Kod yazmadan film: films/<ad>.json
    const jf = resolve(project, 'films', `${name}.json`);
    if (await access(jf).then(() => true, () => false)) taken(jf);
    await mkdir(resolve(project, 'films'), { recursive: true });
    await writeFile(jf, layout({
      $schema: project === root ? '../docs/screenplay.schema.json' : '../node_modules/vithree/docs/screenplay.schema.json', ...(opt.format && { formats: [opt.format] }), set: 'meadow', music: 'playful',
      cast: { mia: { kind: 'critter', color: '#ff9ec2', at: [-4, 0] }, rob: { kind: 'robot', color: '#2ec4b6', at: [1.4, 0] } },
      script: [
        { shot: 'wide', title, for: 2.4 },
        { shot: 'full:mia', mia: ['walk', { to: [-0.5, 0], then: 'rob' }] },
        { shot: 'two', mia: ['say', 'Hello there!'], rob: ['look', 'mia'] },
        { shot: 'close:rob', rob: ['say', 'Hello! Nice to meet you.'] },
        { shot: 'wide', mia: 'cheer', rob: 'wave' },
      ],
    }));
    console.log(`✔ films/${name}.json\n\n  Edit the cast and the script, then:\n${nextSteps(name, { run: RUN, root, project })}`);
    return;
  }
  await mkdir(dir, { recursive: true });
  await writeFile(file, opt.blank ? blank : screenplay);
  console.log(`✔ ${project === root ? 'src/compositions' : 'compositions'}/${name}/index.js\n\n  Edit it, then:\n${nextSteps(name, { run: RUN, root, project })}`);
}

/** Tablonun bir hücresi: satır sonları " / " olur, tırnak içindeki uzun yazı kısalır. */
const oneLine = (s) => String(s).replace(/\s*\r?\n\s*/g, ' / ').replace(/"([^"]{61,})"/g, (_, t) => `"${t.slice(0, 57).trimEnd()}…"`);
/** Çok uzun replikler ve saçma uzunlukta filmler (vithree info). */
function lengthNotes(info) {
  const out = [], secs = info.frames / info.fps, mm = (t) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`, at = (st) => (info.scenes > 1 ? `scene ${st.scene}, step ${st.index}` : `step ${st.index}`);
  const long = (info.steps ?? []).filter((st) => st.talk && (st.talk.chars > 120 || st.talk.seconds > 12));
  for (const st of long.slice(0, 5)) out.push(`${at(st)}: one line of ${st.talk.chars} characters takes ${st.talk.seconds.toFixed(0)} s without a cut. Split it into steps of one sentence, each with its own shot.`);
  const held = (info.steps ?? []).filter((st) => st.held);
  if (held.length) out.push(`${held.slice(0, 6).map(at).join(', ')}${held.length > 6 ? ' and more' : ''}: the title keeps the step on screen for ${held[0].held} s, longer than its actions. Write "for" on the step to choose its length.`);
  if (long.length > 5) out.push(`${long.length - 5} more lines are longer than 120 characters.`);
  if (info.steps && secs > 180) out.push(`The film is ${mm(secs)} long. A cartoon for social media is 0:15 to 1:30; check that no line or "for" is longer than you meant.`);
  return out;
}

/** Film adı verilmemiş: projedeki filmler sayılır. */
function whichFilm(cmd) {
  let own = []; try { own = readdirSync(resolve(project, 'films')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)); } catch { /* films/ yok */ }
  return `${cmd} needs the name of a film: ${own.length ? `vithree ${cmd} ${own[0]}${own.length > 1 ? `   (in films/: ${own.slice(0, 8).join(', ')}${own.length > 8 ? `, … ${own.length - 8} more` : ''})` : ''}` : `there is none in films/ yet; ${RUN} new my-film makes one`}. vithree ${cmd} --help shows the options`;
}
/** vithree info <film> --fix: kısa yazımlar (src/kit/plain.js) dosyaya uzun biçimleriyle yazılır. Döner: yazılacak ileti. */
function fixFile(id) {
  const file = filmFile(id, [project]); if (!file) throw new Error(`--fix works on a film in your films/ folder, and there is no films/${id}.json`);
  const doc = parseJSON(readFileSync(file, 'utf8')); if (!doc.ok) return ''; // JSON hatasını info'nun kendisi söyler
  const ad = isPromo(doc.value), schema = JSON.parse(readFileSync(resolve(root, 'docs', ad ? 'promo.schema.json' : 'screenplay.schema.json'), 'utf8'));
  const kits = [project, root].flatMap((d) => { try { return readdirSync(resolve(d, 'films/brands')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)); } catch { return []; } });
  const { spec, notes } = plain(doc.value, schema, ad ? 'promo' : 'screenplay', { templates: schema.properties.template?.anyOf[0].enum, brands: kits });
  if (!notes.length) return `✔ ${relative(cwd, file)} has no short forms to write out\n`;
  writeFileSync(file, layout(spec));
  return `✔ ${relative(cwd, file)} written out in full:\n${notes.map((n) => `    ${n}`).join('\n')}\n`;
}
/** still, sheet, lint, render: kısa yazım ya da boşa yazılmış alan varsa tek satır. */
const shortNote = (id, notes) => [notes?.short.length ? `  · ${notes.short.length} short form${notes.short.length > 1 ? 's' : ''} in ${id} (vithree info ${id} shows how they are read)` : '', ...(notes?.tips ?? []).map((n) => `  ⚠ ${n}`)].filter(Boolean).join('\n');

async function main() {
  const { pos, opt } = parseArgs(process.argv.slice(2));
  const [cmd0] = pos;
  if (cmd0 === 'version' || (!cmd0 && 'version' in opt) || ['-v', '-V'].includes(cmd0)) { console.log(`vithree ${JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).version}`); process.exit(0); }
  // --help hiçbir şey render etmez: o komutun kullanımını yazar (vithree new kedi --help, vithree help render). `-h` parseArgs'ta konum sayılır.
  const wantsHelp = 'help' in opt || 'h' in opt || pos.includes('-h'), topic = cmd0 === 'help' ? pos[1] : typeof opt.help === 'string' && !HELP[cmd0] ? opt.help : cmd0;
  if ((wantsHelp || cmd0 === 'help' || !cmd0) && !(cmd0 === 'capture' && wantsHelp)) { console.log(HELP[topic] ? helpFor(topic, root) : helpAll({ root, project })); process.exit(0); }
  const cmd = cmd0, typed = [...pos], isFilm = (id) => !!filmFile(id, [project, root]);
  if (!HELP[cmd]) { console.error(`✖ ${unknownCommand(cmd, Object.keys(HELP), isFilm)}`); process.exit(1); }
  if (['render', 'still', 'sheet', 'lint', 'info', 'audio'].includes(cmd)) try { pos.splice(0, pos.length, ...filmArgs(cmd, pos, opt, isFilm)); } catch (e) { console.error(`✖ ${e.message}`); process.exit(1); }
  try { checkOptions(cmd, opt); } catch (e) { console.error(`✖ ${e.message}`); process.exit(1); }
  if (cmd === 'new') return scaffold(pos[1], opt);
  // --format reel: "formats" ile gelen öteki boy kendi kimliğiyle bir filmdir (<ad>-reel). Eskiden sessizce yok sayılıyordu.
  // Filmdeki {{ad}} yerlerinin değerleri (--set, --vars; --data'nın alt süreçlerinde VITHREE_VARS): her komutta geçerlidir.
  let given = null;
  try { given = readVars(process.argv.slice(2), (f) => resolve(project, f)); setVarsQuery(given); } catch (e) { console.error(`✖ ${e.message}`); process.exit(1); }
  if (opt.data != null && !['render', 'lint', 'still'].includes(cmd)) { console.error(`✖ --data works with render (one video per row), lint (check every row before rendering) and still (one frame per row); to look at one version use ${cmd} <film> --set name=value`); process.exit(1); }
  // Birden çok film, `--format all` ya da `--data liste.csv`: her video kendi sürecinde, sırayla (ekran kartını paylaşmazlar). İlki kurulum belleğini
  // doldurur; aynı filmin öteki biçimleri ve öteki satırları ortak insanları ve odayı oradan alır (cli/cache.js).
  if ((cmd === 'render' && (pos.length > 2 || opt.format === 'all' || opt.data != null)) || (['lint', 'still'].includes(cmd) && opt.data != null)) {
    const quiet = cmd === 'lint' && opt.json; // satır başına bir JSON nesnesi: araya başlık ve özet girmez
    let rows = [null], names = [null];
    try {
      if (opt.data != null) { if (opt.data === true) throw new Error('--data needs a file: --data people.csv (or a .json list of objects)'); rows = readData(resolve(project, String(opt.data)), opt.data); names = rowNames(rows); }
      if (!pos[1]) throw new Error(`${cmd}: which film? vithree ${cmd} <film> --data people.csv`);
    } catch (e) { console.error(`✖ ${e.message}`); process.exit(1); }
    const ids = opt.format === 'all' ? pos.slice(1).flatMap((id) => allFormats(id, [project, root])) : pos.slice(1);
    // Sütunlar filmin {{yer}}leriyle örtüşmüyorsa (yanlış yazılmış başlık) bütün videolar aynı çıkar: işe başlamadan söylenir.
    if (opt.data != null && !quiet) for (const id of pos.slice(1)) { const note = dataNote(rows, filmVars(id, [project, root]), opt.data); if (note) console.error(note); }
    const jobs = ids.flatMap((id) => rows.map((row, k) => ({ id, row, name: names[k], label: names[k] ? `${id}-${names[k]}` : id })));
    const rest = withoutOptions(process.argv.slice(2), ['data', 'set', 'vars', ...(opt.format === 'all' ? ['format'] : [])]).filter((a) => !pos.includes(a) && !typed.includes(a));
    if (opt.out != null && jobs.length > 1 && !String(opt.out).includes('%s')) { console.error(`✖ ${cmd}: ${jobs.length} ${cmd === 'still' ? 'rows' : 'videos'} cannot share one --out; write %s where the name goes (--out "out/%s${cmd === 'still' ? '-%d.png' : '.mp4'}"), or leave --out out`); process.exit(1); }
    if (cmd === 'render' && jobs.length > 1 && (opt.splice != null || opt.frames != null)) { console.error('✖ render: --frames and --splice work on one video at a time'); process.exit(1); }
    const lanes = Math.max(1, Math.min(jobs.length, Math.floor(Number(opt.jobs ?? 1)) || 1));
    if (opt.jobs != null && !(Number(opt.jobs) >= 1)) { console.error(`✖ render: --jobs ${opt.jobs} must be a number from 1 (how many videos are made at the same time)`); process.exit(1); }
    let bad = 0, next = 0; const t0 = Date.now(), failed = [];
    const argsOf = (job) => withoutOptions(rest, ['jobs', 'resume']).flatMap((a, k, L) => (L[k - 1] === '--out' || a.startsWith('--out=') ? [a.replace('%s', job.label)] : [a]));
    const envOf = (job) => (job.row ? { ...process.env, VITHREE_VARS: JSON.stringify({ values: { ...given?.values, ...Object.fromEntries(Object.entries(job.row).filter(([, v]) => v !== '' && v != null)) }, strict: false }), VITHREE_VARIANT: job.name } : process.env);
    // Kayıt (cli/batch.js): biten her videonun girdilerinin özeti yazılır. --resume, özeti aynı kalan ve dosyası duran videoyu atlar.
    const batch = cmd === 'render' ? openBatch(project) : null, text = new Map(), kept = [];
    const textOf = (id) => { if (!text.has(id)) { const f = filmFile(id, [project, root]); let t = null; try { t = f ? readFileSync(f, 'utf8') : null; } catch { t = null; } text.set(id, t); } return text.get(id); };
    // Çatının kaynağı, projenin görsel/ses/marka dosyaları (öteki filmlerin JSON'ları sayılmaz) ve kod kompozisyonları: biri değişirse hepsi yeniden yapılır.
    const VERSION = batch ? [treeStamp(resolve(root, 'src')), treeStamp(resolve(project, 'films'), (r) => !r.includes('/') && r.endsWith('.json')), project === root ? '' : treeStamp(resolve(project, 'compositions'))] : null;
    if (batch) for (const job of jobs) { job.digest = batch.digest([VERSION, job.id, textOf(job.id), job.row ? JSON.parse(envOf(job).VITHREE_VARS).values : given?.values ?? null, argsOf(job)]); job.slip = resolve(project, 'out', `.vithree-done-${process.pid}-${jobs.indexOf(job)}`); }
    if (opt.resume) {
      if (cmd !== 'render') { console.error(`✖ --resume works with render: it skips the videos that are already made`); process.exit(1); }
      for (const job of [...jobs]) { const out = batch.done(job.label, job.digest); if (out) { kept.push(job); jobs.splice(jobs.indexOf(job), 1); } }
      if (kept.length) console.log(`▸ --resume: ${kept.length} of ${kept.length + jobs.length} ${kept.length > 1 ? 'videos are' : 'video is'} already made with the same film, values and options${jobs.length ? `; making the other ${jobs.length}` : ''}`);
      else console.log('▸ --resume: nothing to skip (no video was made before with the same film, values and options)');
      if (!jobs.length) { console.log(`\n✔ all ${kept.length} videos are up to date`); process.exit(0); }
    }
    // Durdurulunca: süren videoların süreçleri de durur, kaç videonun bittiği ve nasıl sürdürüleceği söylenir.
    const running = new Set(); let ok = 0;
    STOP.kill.add(() => { for (const c of running) c.kill('SIGTERM'); for (const j of jobs) if (j.slip) rmSync(j.slip, { force: true }); });
    if (jobs.length > 1 && !quiet) STOP.say = () => `stopped: ${ok + kept.length} of ${jobs.length + kept.length} ${cmd === 'render' ? 'videos made' : 'done'}${cmd === 'render' ? `; the same command with --resume makes the other ${jobs.length - ok}` : ''}`;
    // Sunucu ve Chrome bir kez açılır; videoların süreçleri onlara bağlanır (bkz. sharedServer). Açılamazsa her süreç kendininkini açar.
    let hall = null;
    if (jobs.length > 1) try { const server = await startServer(opt), chrome = await launchChrome(); hall = { server, chrome, env: { VITHREE_SESSION: JSON.stringify({ port: server.httpServer.address().port, ws: chrome.wsEndpoint() }) } }; } catch { hall = null; }
    // live: çıktı olduğu gibi akar (tek sıra). Değilse bitince tek parça yazılır: satırlar birbirine karışmaz (--jobs N).
    const one = (i, live) => new Promise((done) => {
      const job = jobs[i], child = spawn(process.execPath, [fileURLToPath(import.meta.url), cmd, job.id, ...argsOf(job)], { env: { ...envOf(job), ...hall?.env, ...(job.slip && { VITHREE_DONE: job.slip }) }, stdio: live ? 'inherit' : ['ignore', 'pipe', 'pipe'] });
      let text = ''; child.stdout?.on('data', (d) => { text += d; }); child.stderr?.on('data', (d) => { text += d; });
      running.add(child);
      child.on('error', () => { running.delete(child); bad++; failed.push(job.label); done(); });
      child.on('close', (code) => {
        running.delete(child); if (STOP.done) return; if (!code) ok++;
        if (code) { bad++; failed.push(job.label); }
        else if (job.slip) { try { batch.record(job.label, job.digest, readFileSync(job.slip, 'utf8')); } catch { /* yol bildirilmedi (ör. --frames ile parça): kayda girmez */ } }
        if (job.slip) rmSync(job.slip, { force: true });
        if (!live) { const lines = text.split(/\r?\n/).map((l) => l.split('\r').at(-1)).filter((l) => /^\s*[✔✖⚠]|error/i.test(l)); console.log(`▸ ${i + 1}/${jobs.length}: ${job.label}\n${(code ? text.trim().split(/\r?\n/).slice(-6) : lines).join('\n')}`); }
        done();
      });
    });
    try {
      if (lanes === 1) for (const [i, job] of jobs.entries()) { if (!quiet) console.log(`${i ? '\n' : ''}▸ ${i + 1}/${jobs.length}: ${job.label}`); await one(i, true); }
      else {
        await one(next++, false); // ilk video tek başına: kurulum belleğini doldurur
        const lane = async () => { while (next < jobs.length) await one(next++, false); };
        await Promise.all(Array.from({ length: lanes }, lane));
      }
    } finally { if (hall) { await closeBrowser(hall.chrome); await hall.server.close().catch(() => {}); } }
    const secs = ((Date.now() - t0) / 1000).toFixed(1), some = `${failed.slice(0, 8).join(', ')}${failed.length > 8 ? '…' : ''}`;
    if (jobs.length > 1 && !quiet) console.log(cmd === 'lint' ? `\n${bad ? '✖' : '✔'} ${bad ? `${bad} of ${jobs.length} have errors: ${some}` : `all ${jobs.length} are clean of errors`} (${secs} s)`
      : `\n${bad ? '✖' : '✔'} ${jobs.length - bad} of ${jobs.length} ${cmd === 'still' ? 'drawn' : 'videos rendered'} (${secs} s)${kept.length ? `; ${kept.length} more ${kept.length > 1 ? 'were' : 'was'} already made` : ''}${bad ? `; failed: ${some}${cmd === 'render' ? '. Run it again with --resume to make only those' : ''}` : ''}`);
    process.exit(bad ? 1 : 0);
  }
  if ('format' in opt && ['still', 'sheet', 'lint', 'render', 'info'].includes(cmd)) {
    try { for (let i = 1; i < pos.length; i++) pos[i] = formatId(pos[i], opt.format, [project, root]); } catch (e) { console.error(`✖ ${e.message}`); process.exit(1); }
  }
  const compId = pos[1];
  if (cmd === 'capture') { // kendi sitenin ekran görüntüleri → films/assets/ (cli/capture.js)
    try { await (await import('./capture.js')).captureCommand(process.argv.slice(3), { project }); process.exit(0); } catch (e) { console.error(`✖ ${e.message}`); process.exit(1); }
  }
  if (cmd === 'tempo') {
    if (!pos[1]) { console.error('Usage: vithree tempo <audio file>'); process.exit(1); }
    const { tempo } = await import('./tempo.js');
    const r = tempo(resolve(process.cwd(), pos[1]));
    console.log(`${r.bpm} BPM · first beat at ${r.offset} s · ${r.duration} s analysed\n  "music": { "file": "${basename(pos[1])}", "bpm": ${Math.round(r.bpm * 100) / 100}, "offset": ${r.offset} }`);
    process.exit(0);
  }
  if (cmd === 'audio') {
    if (!pos[1]) { console.error('Usage: vithree audio <composition…> [--out "out/%s.wav"] [--stem music|voice|sfx|all] [--loudness -14|off] [--report [folder]]'); process.exit(1); }
    try { await audioCommand(pos.slice(1), opt, { root, project }); } catch (e) { console.error(`✖ ${e.message}`); process.exit(1); }
    process.exit(0);
  }
  if (cmd === 'list') {
    const { films, broken } = await withPage(root, (page, server) => listCompositions(page, server, { root, project }));
    if (opt.json) { console.log(JSON.stringify({ films, broken }, null, 2)); process.exit(0); }
    const w = Math.max(...films.map((f) => f.id.length), 4) + 2;
    console.log(`  ${'id'.padEnd(w)}${'kind'.padEnd(9)}${'size'.padEnd(12)}length`);
    for (const f of films.sort((a, b) => a.id.localeCompare(b.id, 'en'))) console.log(`  ${f.id.padEnd(w)}${f.kind.padEnd(9)}${`${f.width}×${f.height}`.padEnd(12)}${f.seconds.toFixed(1).padStart(5)} s`);
    if (broken.length) console.log(`\n  With a mistake (${broken.length}):\n${broken.map((b) => `  ✖ ${b.file}: ${b.message.split('\n')[0]}`).join('\n')}`);
    process.exit(0);
  }
  if (cmd === 'info') {
    if (!pos[1]) { console.error(`✖ ${whichFilm(cmd)}`); process.exit(1); }
    if (opt.fix) try { console.log(fixFile(pos[1])); } catch (e) { console.error(`✖ ${e.message}`); process.exit(1); }
    // Kompozisyonu tarayıcıda derleyip süresini ve (senaryoysa adım adım, reklamsa sahne sahne) zaman çizelgesini yazar.
    const info = await withPage(root, async (page, server) => {
      await requireComposition(page, pos[1], { server, root, project });
      return page.evaluate(async (id) => {
        const c = (await (await import('/src/registry.js')).loadComposition(id)).comp;
        const out = { notes: c.notes ?? null, warnings: (c.screenplay?.scenes ?? []).flatMap((C) => C.warnings ?? []), id: c.id, width: c.width, height: c.height, fps: c.fps, frames: c.durationInFrames, alpha: !!c.alpha, bpm: c.bpm ?? null, steps: c.screenplay?.steps ?? null, scenes: c.screenplay?.scenes.length ?? 0, voices: c.screenplay?.voices ?? null, vars: c.vars ?? null, captions: c.screenplay?.scenes ? c.screenplay.scenes.flatMap((C) => C.subtitles.map((l) => ({ t0: l.t0, t1: l.t1, end: l.end, text: l.text, speaker: l.speaker, italic: !!l.italic }))) : null };
        // Başlık adımı uzatıyor mu (vithree info söyler)? 2.6 sn, "for" yazılmamış başlığın süresidir (film.js).
        for (const C of c.screenplay?.scenes ?? []) for (const T of C.titles ?? []) { const st = out.steps?.find((s) => Math.abs(s.t - T.t) < 1e-3 && s.t1 - s.t > 0); if (st && T.dur === 2.6 && Math.abs(st.t1 - st.t - 2.6) < 0.05 && /", |; |· /.test(st.label)) st.held = 2.6; }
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
    });
    const captions = info.captions; delete info.captions;
    if ('captions' in opt) { /* altyazı dosyası, render etmeden */
      try {
        const kinds = captionKinds(opt.captions), base = resolve(project, opt.out ? String(opt.out).replace(/\.(srt|vtt)$/i, '') : `out/${info.id}`);
        mkdirSync(dirname(base), { recursive: true });
        const files = writeCaptions(base, kinds, captions);
        console.log(files.length ? files.map((f) => `✔ ${f}`).join('\n') : `✖ ${info.id} has no spoken lines: no captions file was written`);
        process.exit(files.length ? 0 : 1);
      } catch (e) { console.error(`✖ ${e.message}`); process.exit(1); }
    }
    if (opt.json) { console.log(JSON.stringify(info, null, 2)); process.exit(0); }
    console.log(`${info.id}: ${info.width}×${info.height} @ ${info.fps} fps · ${info.frames} frames · ${(info.frames / info.fps).toFixed(2)} s${info.bpm ? ` · ${info.bpm} BPM` : ''}${info.alpha ? ' · transparent background (render writes webm, or mov with --as mov)' : ''}`);
    if (info.steps) {
      console.log(`\n  step   time      frames       shot                what`);
      for (const st of info.steps) {
        const f0 = Math.ceil(st.t * info.fps - 1e-6), f1 = Math.ceil(st.t1 * info.fps - 1e-6) - 1; // adımın gerçekten etkin olduğu ilk ve son kare (stüdyoyla aynı)
        const tag = info.scenes > 1 ? `${st.scene}.${st.index}` : String(st.index);
        console.log(`  ${tag.padEnd(5)}  ${st.t.toFixed(2).padStart(6)} s  ${(f1 < f0 ? `at ${f0}` : f1 === f0 ? `${f0}` : `${f0}–${f1}`).padEnd(11)}  ${(st.shot ?? '').padEnd(18)}  ${oneLine(st.label)}`);
      }
      console.log(`\n  A good still per step is the middle of its frame range.${info.steps.some((st) => Math.ceil(st.t1 * info.fps - 1e-6) <= Math.ceil(st.t * info.fps - 1e-6)) ? ' "at" marks a step with no length: its mood or look takes effect at that frame.' : ''}`);
    }
    if (info.notes?.short.length) console.log(`\n  Read as (vithree info ${info.id} --fix writes it into the file):\n${info.notes.short.map((n) => `    ${n}`).join('\n')}`);
    for (const n of [...(info.notes?.tips ?? []), ...new Set(info.warnings), ...lengthNotes(info), ...voiceNotes(info.voices)]) console.log(`\n  ⚠ ${n}`);
    if (info.vars) console.log(`\n  vars: ${Object.entries(info.vars.values).map(([k, v]) => `${k} = ${JSON.stringify(v)}${JSON.stringify(v) !== JSON.stringify(info.vars.defaults[k]) ? ' (set)' : ''}`).join(' · ')}\n  another version: --set name=value, or one video per row with render --data rows.csv`);
    if (info.promo) {
      console.log(`\n  scene  time      frames       type        what`);
      for (const sc of info.promo.scenes) console.log(`  ${String(sc.index).padEnd(5)}  ${sc.t.toFixed(2).padStart(6)} s  ${sc.frames.join('–').padEnd(11)}  ${sc.type.padEnd(10)}  ${oneLine(sc.label).length > 60 ? oneLine(sc.label).slice(0, 59) + '…' : oneLine(sc.label)}`);
      console.log(`\n  A good still per scene is the middle of its frame range.`);
    }
    process.exit(0);
  }
  if (cmd === 'voice') {
    const importing = pos[1] === 'import' && (pos[2] || opt.film), film = importing ? opt.film : pos[1];
    if (!film || film === true || (importing && !pos[2])) { console.error('Usage: vithree voice <film> [--provider elevenlabs|say] [--only e1,pip-3] [--force] [--list]\n       vithree voice import <folder> --film <film> [--only e1,pip-3]'); process.exit(1); }
    const { voice, importVoices } = await import('./voice.js');
    // Senaryoyu tarayıcıda derleyip replikleri okur (filmler tarayıcı modülleridir).
    const readScreenplay = (id) => withPage(root, async (page, server) => { await requireComposition(page, id, { server, root, project }); return page.evaluate(async (id) => {
      const sp = (await (await import('/src/registry.js')).loadComposition(id)).comp.screenplay;
      if (!sp) return null;
      const actors = new Map(), lines = sp.voices.lines;
      for (const C of sp.scenes) for (const n of C.names) if (!actors.has(n)) actors.set(n, { name: n, kind: C.actors[n].spec.kind, voice: C.actors[n].spec.voice ?? null });
      // Anlatıcı da bir sestir: replikleri "narrator" adıyla kaydedilir.
      if (lines.some((l) => l.speaker === 'narrator')) actors.set('narrator', { name: 'narrator', kind: 'narrator', voice: sp.narrator ?? null });
      return { actors: [...actors.values()], lines };
    }, id); });
    try { if (importing) await importVoices({ root: project, folder: pos[2], id: film, opt, readScreenplay }); else await voice({ root: project, id: film, opt, readScreenplay }); } catch (e) { console.error(`✖ ${e.message}`); process.exit(1); }
    process.exit(0);
  }
  if (cmd === 'dev') { // stüdyo: tarayıcıda önizleme
    const server = await withDepsLock(root, async () => { const v = await createServer({ root, server: { open: opt.open !== 'false' } }); await v.listen(); return v; });
    server.printUrls();
    await new Promise(() => {});
  }
  if (!pos[1]) { console.error(`✖ ${whichFilm(cmd)}`); process.exit(1); }
  if (opt.frames != null && cmd === 'render') try { frameRanges(opt.frames, null, { many: !!opt.splice }); } catch (e) { console.error(`✖ ${e.message}`); process.exit(1); } /* biçim hatası Chrome açılmadan söylenir */
  if (opt.splice && !opt.frames) { console.error('Usage: vithree render <composition> --splice [out/f.mp4] --frames a-b   (--changed finds the frames by itself)'); process.exit(1); }
  const scale = parseFloat(opt.scale ?? (cmd === 'lint' ? 0.5 : 1));
  let sink = null, audioPath = null;
  const tStart = Date.now();
  if (cmd === 'render' && await new Promise((res) => execFile('ffmpeg', ['-version'], (e) => res(e?.code === 'ENOENT')))) { console.error(`✖ ${ffmpegHelp()}`); process.exit(1); } // sekmeler ısınmadan söylenir
  const tcpFeed = cmd === 'render' ? ffmpegHasTcp() : null; // sekmeler ısınırken sorulur

  const session = process.env.VITHREE_SESSION ? JSON.parse(process.env.VITHREE_SESSION) : null; // toplu render: sunucu ve Chrome ana süreçte açık
  const server = session ? sharedServer(session, opt) : await startServer(opt);
  const { port } = server.httpServer.address();

  // Kareler WebSocket ile gelir: önce metin başlık ("frame 120" / "audio"), ardından ikili gövde. Kare numaralarını CLI dağıtır: hazır
  // olan sekme ("ready") IN_FLIGHT kare alır, gönderdiği her kare sıraya girince bir yenisini. Böylece sekmeler ısındıkça işe katılır,
  // hızlı olan çok çizer, ffmpeg yetişemezse hepsi bekler.
  const IN_FLIGHT = 3;
  let job = null; // { grant(ws), done(stats) }: o an çizilen kare aralığı
  const receiver = new WebSocketServer({ host: '127.0.0.1', port: 0, maxPayload: 1 << 30 });
  await new Promise((r) => receiver.once('listening', r));
  receiver.on('connection', (ws) => {
    let head = null;
    ws.on('message', async (data, isBinary) => {
      if (!isBinary) {
        head = data.toString().split(' ');
        if (head[0] === 'done') { ws.drawing = false; job?.done(JSON.parse(head.slice(1).join(' '))); }
        else if (head[0] === 'ready') { ws.drawing = true; ws.out = new Set(); for (let n = 0; n < IN_FLIGHT; n++) job?.grant(ws); }
        return;
      }
      if (head[0] === 'frame') { ws.out?.delete(+head[1]); job?.beat(); await sink.push(+head[1], data); job?.grant(ws); return; }
      audioPath = resolve(tmpdir(), `vithree-${process.pid}.wav`);
      writeFileSync(audioPath, data);
      ws.send('ok');
    });
    ws.on('close', () => { if (ws.drawing) { ws.drawing = false; job?.lost(ws); } }); // çizerken kapanan bağlantı: sekme çöktü (bellek, GPU)
  });
  const sinkUrl = `ws://127.0.0.1:${receiver.address().port}`;
  const urlOf = (id, size, shared) => `http://127.0.0.1:${port}/render.html?comp=${id}&scale=${size}&sink=${encodeURIComponent(sinkUrl)}${shared ? '&audio=shared' : ''}${opt.subtitles === 'off' ? '&subtitles=off' : ''}${varsQuery()}`;

  let browser = null, tabs = null;
  if (session) try { browser = await puppeteer.connect({ browserWSEndpoint: session.ws, protocolTimeout: 0 }); tabs = await browser.createBrowserContext(); } catch { browser = null; tabs = null; } // ortak Chrome gitmişse kendi Chrome'u
  const ownChrome = !browser;
  if (ownChrome) { browser = await launchChrome(); tabs = browser; } // tabs: sekmelerin açıldığı yer. Ortak Chrome'da her video kendi bağlamındadır (sesi paylaşan kanal ötekilere karışmaz)

  /** Sayfadan dönmeyen çağrı (kompozisyonda sonsuz döngü, yanıt vermeyen GPU) komutu sonsuza kadar bekletmez: `--stall` saniye (180; 0: sınırsız). */
  const within = (promise, what, page = null) => {
    const s = Math.max(0, parseFloat(opt.stall ?? process.env.VITHREE_STALL ?? 180)), racers = [promise]; let timer = null;
    if (s) racers.push(new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(`${what} did not come back in ${s} s: the tab is stuck (an endless loop in the composition, or a GPU that stopped answering). --stall <seconds> waits longer; --stall 0 waits for ever`)), s * 1000); }));
    if (page?.vithreeCrash) racers.push(page.vithreeCrash); // çöken sekmenin çağrısı hiç dönmez
    return Promise.race(racers).finally(() => clearTimeout(timer));
  };

  const told = new Set(); // her sekme aynı uyarıyı yineler: bir kez yazılır
  const openPage = async ({ id = compId, size = scale, shared = false, width = null, brief = false, silent = false } = {}) => { // shared: sesi, onu üretmiş olan açık sekmeden al
    const page = await tabs.newPage();
    page.on('pageerror', (e) => console.error('\n[page error]', e.message));
    // Sekme çökerse (bellek, GPU) bekleyen çağrılar hiç dönmez: tek sekmeli komutlar (still, lint, sheet) iletisiz dururdu. Çöküş yalnız bekleyen bir
    // çağrıyı düşürür (within): Windows'ta iş bitip sekme kapanırken de "Page crashed!" gelir, o zararsızdır ve komutu düşürmemelidir.
    page.vithreeCrash = new Promise((_, rej) => page.on('error', (e) => { page.vithreeGone = true; rej(new Error(`${id}: the browser tab stopped (${e.message}). The film may need more memory than this machine has free: try a smaller --scale`)); }));
    page.vithreeCrash.catch(() => {});
    // Kartın reddettiği çizim (GL_INVALID_…) karede eksik parça demektir: sayılır, lint hata olarak bildirir; ekrana yalnız ilki yazılır.
    page.vithreeGL = []; page.on('console', (m) => { if (!['error', 'warn'].includes(m.type())) return; const gl = GL_REFUSED.test(m.text()); if (gl) page.vithreeGL.push(m.text()); if (gl && page.vithreeGL.length > 1) return; const own = /^vithree: (.*)/s.exec(m.text()), line = own ? `  ⚠ ${own[1]}` : `[browser ${m.type()}] ${m.text()}`; if (told.has(line)) return; told.add(line); console.error(`${process.stdout.isTTY || opt.json ? '\n' : ''}${line}`); });
    const prof = process.env.VITHREE_PROFILE ? await page.createCDPSession() : null; // kurulumun işlemci profili: VITHREE_PROFILE=dosya.cpuprofile (Chrome DevTools açar)
    if (prof) { await prof.send('Profiler.enable'); await prof.send('Profiler.setSamplingInterval', { interval: 500 }); await prof.send('Profiler.start'); }
    // Sayfanın yüklenmesi: puppeteer'ın 30 s'lik sınırı yavaş makinede (yazılım GL, çöken sekmenin yerine açılan yenisi) yetmiyor ve render'ı
    // "Navigation timeout" diye düşürüyordu. Sınır 3 dakikadır; aşılırsa ne olduğu söylenir.
    await page.goto(`${urlOf(id, size, shared)}${width ? `&width=${width}` : ''}${brief ? '&audio=brief' : silent ? '&audio=off' : ''}`, { waitUntil: 'load', timeout: PAGE_LOAD_MS })
      .catch((e) => { throw /timeout/i.test(e.message) ? new Error(`${id}: the page did not load in ${PAGE_LOAD_MS / 1000} s (the machine may be out of memory or very busy)`) : e; });
    /* Yük altında sayfa "load" dediği hâlde giriş modülü gelmemiş olabilir (window.__vithree yok): "reading 'ready'" diye düşmek yerine kısa süre
       beklenir, gelmezse sayfa bir kez yeniden yüklenir. evaluate meşgul sayfayı bekler: uzun kurulum (yazılım GL) süreyi doldurup yeniden yükletmez. */
    const booted = async () => { for (let i = 0; i < 20; i++) { if (await Promise.race([page.evaluate(() => !!window.__vithree), page.vithreeCrash])) return true; await new Promise((r) => setTimeout(r, 250)); } return false; };
    if (!(await booted().catch(() => true))) { await page.reload({ waitUntil: 'load', timeout: PAGE_LOAD_MS }).catch(() => {}); await booted().catch(() => {}); }
    const info = await Promise.race([page.evaluate(() => window.__vithree.ready), page.vithreeCrash]).catch(async (e) => {
      if (page.vithreeGone) throw e;
      const p = await page.evaluate(() => window.__vithree?.problem ?? null).catch(() => null); // film yok ya da hatalı: yalnız kendi iletisi yazılır
      throw p ? new Error(p.code ? await explainModule(server, p.text, { root, project }) : p.text) : e;
    });
    if (prof) { const { profile } = await prof.send('Profiler.stop'); writeFileSync(resolve(project, process.env.VITHREE_PROFILE), JSON.stringify(profile)); await prof.detach(); }
    return { page, info };
  };

  try {
    if (cmd === 'still') {
      // --frame 120  ya da  --frame 0,60,120 (çoklu karede --out içinde %d kullanın)
      const { page, info: I } = await openPage({ silent: true }), pick = opt.frame == null ? goodFrame(I.segments, I.durationInFrames, I.fps) : null;
      const frames = pick ? [pick.frame] : String(opt.frame).split(',').map((f) => parseInt(f, 10)); checkFrames(frames, I.durationInFrames); if (shortNote(compId, I.notes)) console.error(shortNote(compId, I.notes)); // ses üretilmez: senaryolarda resim sesten bağımsızdır
      if (opt.debug) setupReport(I);
      for (const frame of frames) {
        const out = resolve(project, (opt.out ?? `out/${compId}${process.env.VITHREE_VARIANT ? `-${process.env.VITHREE_VARIANT}` : ''}-%d.png`).replace('%d', frame));
        mkdirSync(dirname(out), { recursive: true });
        const dataUrl = await within(page.evaluate((f) => window.__vithree.still(f), frame), `frame ${frame}`, page);
        writeFileSync(out, Buffer.from(dataUrl.split(',')[1], 'base64'));
        console.log(out);
        const warn = stillWarning(await within(page.evaluate((f) => window.__vithree.stillExposure(f), frame), `frame ${frame}`, page));
        if (warn) console.log(`  ⚠ ${warn}`);
      }
      if (pick) console.log(`  frame ${pick.frame}${pick.index ? `, the middle of ${I.ad ? 'scene' : 'step'} ${pick.index}` : ''}; --frame 30,90 chooses others, and vithree sheet ${compId} shows the whole film`);
      return;
    }

    if (cmd === 'sheet') {
      // Kontak sayfası: filmin tamamı tek görselde, her hücrede zamanı ve adımı. Yalnız gereken kareler çizilir (bkz. render-entry.js → sheet).
      const every = Math.max(0.05, parseFloat(opt.every ?? 1) || 1), cols = Math.max(1, parseInt(opt.cols ?? 6, 10) || 6), width = Math.max(64, parseInt(opt.width ?? 480, 10) || 480);
      const ids = pos.slice(1); let broken = false;
      if (opt.out && ids.length > 1 && !String(opt.out).includes('%s')) { console.error('✖ sheet: for more than one film "--out" needs %s for the name of the film, like --out "out/%s-sheet.png"'); process.exitCode = 1; return; }
      for (const id of ids) {
        try {
          const out = resolve(project, String(opt.out ?? 'out/%s-sheet.png').replace('%s', id)), { page, info: S } = await openPage({ id, width, silent: true });
          const r = await Promise.race([page.evaluate((o) => window.__vithree.sheet(o), { every, cols, labels: !('no-labels' in opt) }), page.vithreeCrash]);
          await page.close();
          mkdirSync(dirname(out), { recursive: true });
          writeFileSync(out, Buffer.from(r.png.split(',')[1], 'base64'));
          if (shortNote(id, S.notes)) console.error(shortNote(id, S.notes));
          console.log(`✔ ${out}  (${r.count} frame${r.count === 1 ? '' : 's'}, one every ${every} s, ${cols} per row${r.width < width - 1 && opt.width ? `; cells are ${r.width} px wide` : ''})`);
        } catch (e) { if (ids.length === 1) throw e; broken = true; console.error(`✖ ${e.message.includes(id) ? '' : `${id}: `}${e.message}`); }
      }
      if (broken) process.exitCode = 1;
      return;
    }

    if (cmd === 'lint') {
      // Denetim: örnek kareler küçük çizilir ve ölçülür (bkz. lint.js). Hata varsa çıkış kodu 1; --strict uyarıları da hata sayar.
      const done = [];
      let broken = false;
      for (const id of pos.slice(1)) {
        const tty = !opt.json && process.stdout.isTTY;
        let began = Date.now(), told = began;
        try {
          const opened = Date.now(), { page, info: I } = await openPage({ id, brief: true }); began = Date.now();
          if (opt.debug && !opt.json) setupReport(I);
          const prof = process.env.VITHREE_PROFILE_LINT ? await page.createCDPSession() : null; /* denetimin işlemci profili: VITHREE_PROFILE_LINT=dosya.cpuprofile */
          if (prof) { await prof.send('Profiler.enable'); await prof.send('Profiler.setSamplingInterval', { interval: 500 }); await prof.send('Profiler.start'); }
          const res = await lintPage(page, { guard: (p, what) => within(p, what, page), crash: page.vithreeCrash, every: opt.every ? Math.max(0.1, parseFloat(opt.every)) : null, motion: !!opt.motion, onStrip: (i, png) => { // --motion: her bulgunun art arda 12 karesi
            const out = resolve(project, `out/${id}-motion/${String(i.frame).padStart(4, '0')}-${i.code}.png`); mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, Buffer.from(png.split(',')[1], 'base64')); return out;
          }, onProgress: (n, of) => {
            if (tty) process.stdout.write(`\r  ${id}: ${n}/${of} frames `);
            else if (Date.now() - told > 10000) { told = Date.now(); console.error(`  ${id}: ${n}/${of} frames, about ${Math.ceil(((told - began) / n) * (of - n) / 1000)} s left`); } // uçbirim değilse: 10 saniyede bir satır
          } });
          if (prof) { const { profile } = await prof.send('Profiler.stop'); writeFileSync(resolve(project, process.env.VITHREE_PROFILE_LINT), JSON.stringify(profile)); await prof.detach(); }
          await page.close();
          const times = res.times; delete res.times;
          if (opt.samples) for (const s of res.samples) { delete s.sig; delete s.hash; } else { delete res.samples; delete res.flicker; } // --samples: her karenin bütün ölçümleri de yazılır
          done.push(res);
          if (!opt.json) console.log(`${tty ? '\r\x1b[K' : ''}${report(res)}${shortNote(id, I.notes) ? `\n${shortNote(id, I.notes)}` : ''}`);
          if (opt.debug && !opt.json) console.log(`  lint: set-up and sound ${((began - opened) / 1000).toFixed(1)} s · motion along the whole film ${(times.motion / 1000).toFixed(1)} s · ${res.sampled} frames ${(times.frames / 1000).toFixed(1)} s · flicker at the cuts ${(times.flicker / 1000).toFixed(1)} s · drawn twice ${(times.pure / 1000).toFixed(1)} s`);
        } catch (e) { broken = true; const message = e.message; done.push({ id, error: message }); if (!opt.json) console.error(`✖ ${message.includes(id) ? '' : `${id}: `}${message}`); }
      }
      if (opt.json) console.log(JSON.stringify(pos.length > 2 ? done : done[0], null, 2));
      if (broken || done.some((d) => d.errors || (opt.strict && d.warnings))) process.exitCode = 1;
      return;
    }

    { // yanlış ad, pahalı hazırlıktan (ve "warming up" yazısından) önce söylenir
      const blank = await tabs.newPage(); await blank.goto(`http://127.0.0.1:${port}/render.html${varsQuery().replace('&', '?')}`, { waitUntil: 'load', timeout: PAGE_LOAD_MS });
      await requireComposition(blank, compId, { server, root, project }); await blank.close();
    }
    const t0 = Date.now();
    let concurrency = Math.max(1, parseInt(opt.concurrency ?? 4, 10)), keep = null; // keep: sesi üretmiş olan küçük sekme
    let outSoFar = null; /* durdurma iletisi için: çıktının yolu belli olunca dolar */
    if (!process.env.VITHREE_DONE) STOP.say = () => `stopped: the film was not finished, ${outSoFar && existsSync(outSoFar) ? `${outSoFar} is still the earlier render` : 'no file was written'}`; /* toplu üretimde bunu ana süreç söyler */
    // Yalnız değişen kısım: --splice (aralık elle verilir) ya da --changed (aralık parmak izinden bulunur). Bkz. splice.js.
    const outName = `${compId}${process.env.VITHREE_VARIANT ? `-${process.env.VITHREE_VARIANT}` : ''}`; /* --data satırının videosu: film-ad */
    const patchFile = opt.splice ? resolve(project, opt.splice === true ? `out/${outName}.mp4` : opt.splice) : opt.changed ? resolve(project, opt.out ?? `out/${outName}.mp4`) : null;
    let patch = null, prints = null; // patch: { ranges, video, audio: 'new' | 'keep' }
    if (patchFile && opt.splice) patch = { ranges: frameRanges(opt.frames, null, { many: true }), video: probeVideo(patchFile), audio: opt.audio === 'keep' ? 'keep' : 'new' };
    if (opt.changed) {
      process.stdout.write('▸ comparing with the last render…');
      const small = [await openPage({ size: FINGERPRINT_SCALE })], I = small[0].info;
      if (!I.serial) small.push(...await Promise.all(Array.from({ length: concurrency - 1 }, () => openPage({ size: FINGERPRINT_SCALE, shared: true }))));
      const parts = await Promise.all(small.map(({ page }, k) => page.evaluate((a) => window.__vithree.fingerprint(a), { first: 0, last: I.durationInFrames - 1, step: small.length, offset: k })));
      const frames = []; for (const p of parts) for (const [f, h] of p) frames[f] = h;
      prints = { scale, crf: String(opt.crf ?? 19), preset: opt.preset ?? 'faster', loudness: String(opt.loudness ?? -14), audio: await small[0].page.evaluate(() => window.__vithree.audioPrint()), frames };
      const old = readSidecar(patchFile), alike = old && ['scale', 'crf', 'preset', 'loudness'].every((k) => old[k] === prints[k]);
      if (alike && old.frames.length === frames.length) {
        const diff = frames.flatMap((h, f) => (h === old.frames[f] ? [] : [f])), sound = sameSound(old.audio, prints.audio) ? 'keep' : 'new';
        console.log(` ${diff.length} of ${frames.length} frames changed${sound === 'new' ? ', and the sound' : ''}  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
        if (!diff.length && sound === 'keep') { if (process.env.VITHREE_DONE) try { writeFileSync(process.env.VITHREE_DONE, patchFile); } catch { /* bkz. aşağıdaki bildirim */ } console.log(`✔ ${patchFile} is up to date`); return; }
        patch = { ranges: toRanges(diff, Math.round(I.fps / 2)), video: probeVideo(patchFile), audio: sound };
      } else console.log(` ${!old ? 'nothing to compare with' : !alike ? 'made with other settings' : `the length changed (${old.frames.length} → ${frames.length} frames)`}: rendering the whole film`);
      for (const { page } of small.slice(1)) await page.close();
      if (I.serial) await small[0].page.close(); else keep = small[0].page;
    }
    process.stdout.write('▸ warming up (shader compilation + audio synthesis)…');
    // puppeteer her sekmede DevTools'un Network alanını açar; açıkken Chrome, giden her WebSocket iletisini
    // (yani her kareyi, base64 olarak) DevTools bağlantısından Node'a da yollar. Sayfa yüklendikten sonra bu
    // bildirimler gereksizdir; kapatınca tam boyutta render hızı ölçümlerde 1,6 katına çıktı. _client() puppeteer'ın
    // iç arayüzüdür: bulunamazsa render yine çalışır, yalnızca yavaş yoldan (--debug hangisi olduğunu yazar).
    let quiet = true;
    let crashes = 0;
    const crashAt = new Set(String(process.env.VITHREE_CRASH_AT ?? '').split(',').filter(Boolean).map(Number)); // sınama: bu kareler verilirken çizen bir sekme bilerek çökertilir (tests/run.js)
    const gone = (page, e) => page.vithreeGone || /crash|Target closed|Session closed|detached|destroyed/i.test(e?.message ?? ''); // çöken sekmenin bekleyen çağrısı hata verir: iş öteki sekmelerde sürer
    const openWorker = async (shared) => {
      const w = await openPage({ shared });
      w.page.vithreeWorker = true;
      await Promise.resolve().then(() => w.page._client().send('Network.disable')).catch(() => { quiet = false; });
      return w;
    };
    // İlk sekme sesi üretir ve hemen çizmeye başlar; ötekiler o çizerken ısınır, sesi ondan alır ve hazır oldukça katılır.
    const workers = [await openWorker(!!keep)];
    if (opt.debug) { console.log(''); setupReport(workers[0].info); }
    await keep?.close();
    const tReady = Date.now();
    const info = workers[0].info;
    // Bir karenin maliyeti filmin iki yerinde ölçülür; sekme sayısı buna göre seçilir (--concurrency verilmişse o kadar).
    const range = opt.frames && !patch ? frameRanges(opt.frames, info.durationInFrames)[0] : [0, info.durationInFrames - 1];
    const cost = await Promise.race([workers[0].page.vithreeCrash, workers[0].page.evaluate((f) => window.__vithree.measure(f), [0.35, 0.7].map((u) => Math.round(range[0] + (range[1] - range[0]) * u)))]);
    if (patch) {
      const N = info.durationInFrames;
      checkSpliceable(patchFile, patch.video, info);
      if (opt.splice) patch.ranges = frameRanges(opt.frames, N, { many: true, clamp: false });   /* --changed aralıklarını kendi buldu; --frames yalnız --splice ile gelir */
      patch.ranges = toKeyframes(patch.ranges, patch.video.keys, N);
      if (patch.audio === 'new' && (!info.hasAudio || !patch.video.hasAudio)) patch.audio = patch.video.hasAudio ? 'keep' : null; // sesi olmayan kompozisyona sonradan eklenen ses korunur
    }
    const [first, last] = patch ? patch.ranges[0] : range;
    if (opt.frames && !patch && last < frameRanges(opt.frames)[0][1]) console.log(`▸ --frames ${opt.frames}: the film ends at frame ${last}, so that is the last one drawn`);
    const total = patch ? patch.ranges.reduce((n, [a, b]) => n + b - a + 1, 0) : last - first + 1;
    // Çıktı biçimi: --format ya da --out'un uzantısı. mp4 (H.264) varsayılandır; webm (VP9 + Opus), mov (ProRes 422 HQ + PCM, kurgu için), gif (sessiz, 15 fps).
    const kind = String(opt.as ?? (opt.out && !patchFile ? extname(String(opt.out)).slice(1) : '') ?? '').toLowerCase() || (info.alpha ? 'webm' : 'mp4'); // saydam film mp4'e sığmaz: adı verilmemişse webm
    if (!FORMATS[kind]) throw new Error(`render: unknown format "${kind}" (known: ${Object.keys(FORMATS).join(', ')})`);
    if (info.alpha && !FORMATS[kind].alpha) throw new Error(`render: ${info.id} has a transparent background and ${kind} cannot hold one: use --as webm (VP9, for the web and for streaming tools) or --as mov (ProRes 4444, for editing)${patchFile ? '; --changed and --splice need mp4, so they do not work here' : ''}`);
    if (patchFile && kind !== 'mp4') throw new Error(info.alpha && !opt.as ? `render: --changed and --splice work on mp4 files only, and ${compId} has a transparent background (it is written as webm or mov): render it whole, without ${opt.changed ? '--changed' : '--splice'}` : `render: --changed and --splice work on mp4 files only (asked for ${kind})`);
    if (opt.out && !patchFile && extname(String(opt.out)).slice(1).toLowerCase() !== kind) throw new Error(`render: --out ${opt.out} does not end in .${kind} (the --as asked for)`);
    const out = resolve(project, opt.out ?? patchFile ?? `out/${outName}.${kind}`);
    outSoFar = out;
    const captionsWanted = 'captions' in opt ? captionKinds(opt.captions) : null;
    // Hareket bulanıklığı: her kare için `sub` ara kare çizilir, obtüratörün açık kaldığı kadarı ffmpeg'de ortalanır (tmix). Süre sub katına çıkar.
    const sub = opt['motion-blur'] ? Math.round(opt['motion-blur'] === true ? 8 : Number(opt['motion-blur'])) : 1, shutter = Number(opt.shutter ?? 180);
    if (!(sub >= 1 && sub <= 32)) throw new Error(`render: --motion-blur ${opt['motion-blur']} must be a number of samples from 2 to 32 (8 when left out)`);
    if (!(shutter > 0 && shutter <= 360)) throw new Error(`render: --shutter ${opt.shutter} must be an angle from 1 to 360 (180 when left out)`);
    if (sub > 1 && patchFile) throw new Error('render: --motion-blur does not work with --changed or --splice; render the whole film');
    // Donanım kodlayıcısı: 1080p'de x264 çizimden yavaştır ve işlemciyi sekmelerle paylaşır; ekran kartının kodlayıcısı ikisini de çözer.
    // Aynı boyutta kalite biraz düşer, bu yüzden istenince açılır. Çalışmıyorsa (sürücü yok, uzak makine) x264'e dönülür.
    if (opt.encoder != null && !['hardware', 'x264'].includes(opt.encoder)) throw new Error(`render: --encoder ${opt.encoder} is not known (use hardware or x264)`);
    if (opt.encoder === 'hardware' && kind !== 'mp4') throw new Error(`render: --encoder hardware makes mp4 files only, not ${kind}`);
    if (opt.encoder === 'hardware' && (patchFile || opt.changed)) throw new Error('render: --encoder hardware does not work with --changed or --splice; render the whole film');
    const hw = opt.encoder === 'hardware' ? hardwareEncoder(opt, info) : null;
    const hwNote = opt.encoder === 'hardware' ? (hw ? `▸ encoding on the graphics card (${hw[1]})` : '▸ no working hardware encoder found in ffmpeg: encoding with x264') : null;
    const mix = Math.max(1, Math.round((sub * shutter) / 360)), blur = sub > 1 ? [`tmix=frames=${mix}`, `select='not(mod(n-${mix - 1}\\,${sub}))'`] : [];
    mkdirSync(dirname(out), { recursive: true });
    if (opt.debug) console.log(` one frame: ${cost.cpu.toFixed(1)} ms of JavaScript and draw calls, ${cost.gpu.toFixed(1)} ms of GPU`);
    console.log(` done\n▸ ${info.id}: ${info.width}×${info.height} @ ${info.fps}fps, ${total}${patch ? ` of ${info.durationInFrames}` : ''} frames · GPU: ${info.gpu}`);
    if (hwNote) console.log(hwNote);
    if (patch) console.log(`▸ replacing ${patch.ranges.length ? `frames ${patch.ranges.map((r) => r.join('–')).join(', ')} (widened to the nearest keyframes)` : 'the sound'}; the rest is copied`);

    // Video klibi kullanan kompozisyonlar (loadClip) yalnızca öndeki sekmede kare çözebilir: tek sekmeyle render edilir.
    concurrency = info.serial ? 1 : opt.concurrency ? concurrency : tabsFor(cost, total, tReady - t0);
    let finished = false, late = null, startOn = null; // startOn(sekme): süren işe katar
    for (let n = 1; n < concurrency; n++) openWorker(info.hasAudio).then((w) => { workers.push(w); startOn?.(w); }, (e) => { if (!finished) late?.(e); });

    const withAudio = patch ? patch.audio === 'new' : info.hasAudio && !opt.frames && opt.audio !== 'false' && opt.as !== 'gif' && !/\.gif$/i.test(String(opt.out ?? ''));
    if (withAudio) await Promise.race([workers[0].page.vithreeCrash, workers[0].page.evaluate(() => window.__vithree.sendAudio())]);
    for (const n of voiceNotes(info.voices)) console.log(`  ⚠ ${n}`);

    // Ses yüksekliği: film ölçülür (EBU R128) ve yayın düzeyine getirilir; tepeler sınırlayıcıyla -1 dB'de tutulur.
    //   --loudness -14 (varsayılan, LUFS) · --loudness off
    const audioFilter = withAudio ? loudnessFilter(audioPath, opt) : [];

    /** Bir kare aralığını çizip `to` dosyasına kodlar. sound: ses de girsin mi; before: ilerleme çubuğunda daha önce biten kareler. */
    let tRender = null, tWorkers = tReady, tFrames = tReady, feedKind = 'stdin', blocked = 0;
    const encode = async ({ first, last, to, sound = false, before = 0 }) => {
      const F = FORMATS[patch ? 'mp4' : kind]; if (!F.audio) sound = false;
      const feed = (await tcpFeed) ? createTcpServer() : null;
      if (feed) await new Promise((res, rej) => feed.once('error', rej).listen(0, '127.0.0.1', res));
      const ready = cost.format === 'yuv420p', ff = spawn(
        'ffmpeg',
        [
          '-y', '-loglevel', 'error',
          '-f', 'rawvideo', '-pix_fmt', cost.format, ...(ready ? ['-color_range', 'tv', '-colorspace', 'bt709'] : []), '-s', `${info.width}x${info.height}`, '-framerate', String(info.fps * sub), '-i', feed ? `tcp://127.0.0.1:${feed.address().port}` : 'pipe:0',
          ...(sound ? ['-i', audioPath] : []),
          ...(() => { const vf = info.alpha ? [...(blur.length ? ['format=gbrap', 'premultiply=inplace=1', ...blur, 'unpremultiply=inplace=1'] : []), 'scale=out_color_matrix=bt709:out_range=tv', `format=${F.alpha}`] /* kare düz alfalı ve üstten alta gelir (src/core/readback.js); ortalama ön çarpımlı alınır, yoksa saydam kenar kararır */ : [...(ready ? [] : ['vflip', 'scale=out_color_matrix=bt709:out_range=tv', 'format=yuv420p']), ...blur, ...F.vf(info, opt)]; return vf.length ? ['-vf', vf.join(',')] : []; })(), // yuv420p'yi GPU hazırladı (src/core/readback.js)
          ...(sub > 1 ? ['-fps_mode', 'cfr', '-r', String(info.fps)] : []), ...(hw ?? F.video(opt, info)), ...(prints ? ['-g', String(Math.round(info.fps * 2))] : []), // --changed: sık anahtar kare, sonraki eklemeler kısa kalsın
          ...(F.gif ? [] : ['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv']),
          ...(sound ? [...audioFilter, ...F.audio, '-shortest'] : []),
          ...F.tail, to,
        ],
        { stdio: [feed ? 'ignore' : 'pipe', 'inherit', 'inherit'] },
      );
      // Windows'ta ffmpeg bir aracı süreçle (chocolatey shim) başlamış olabilir: yalnız o ölürse asıl ffmpeg dosyayı ve boruları açık tutar.
      const stopFf = () => { try { if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(ff.pid), '/T', '/F'], { stdio: 'ignore' }); else ff.kill('SIGKILL'); } catch { /* zaten kapanmış */ } };
      STOP.kill.add(stopFf); ff.on('close', () => STOP.kill.delete(stopFf));
      const ffDone = new Promise((res, rej) => {
        ff.on('error', (e) => rej(new Error(`ffmpeg could not be started (${e.message})`)));
        ff.on('close', (c) => (c === 0 ? res() : rej(new Error(`ffmpeg exited with code ${c}`))));
      });
      ffDone.catch(() => {}); // hata, aşağıda beklendiği yerde ele alınır
      // TCP'de ffmpeg bağlanana kadar beklenir; bağlanamadan çıkarsa (ör. geçersiz --preset) hatası hemen görünür.
      const ffIn = feed ? await Promise.race([new Promise((res) => feed.once('connection', res)), ffDone.then(() => { throw new Error('ffmpeg exited before reading any frame'); })]) : ff.stdin;
      feed?.close(); // tek bağlantı yeter
      ffIn.on('error', () => {}); // ffmpeg erken çıkarsa yazma hatası değil, ffmpeg'in çıkış kodu bildirilir

      tRender ??= Date.now();
      sink = new OrderedSink(ffIn, first * sub - (sub > 1 ? mix - 1 : 0), concurrency * 3);
      sink.onProgress = (n) => {
        n = Math.max(0, Math.floor((n - (sub > 1 ? mix : 1)) / sub) + 1) + before; // ara kareler: biten çıktı karesi sayılır
        if (n % 10 && n !== total) return;
        const el = (Date.now() - t0) / 1000;
        if (process.env.VITHREE_PROGRESS) console.log(`@progress ${n} ${total}`); /* Node API (cli/api.js) ilerlemeyi bu satırlardan okur */
        if (!process.stdout.isTTY) { // günlük dosyası, boru, ajan: satır başı yazılmaz; aşama başına tek satır, bittiğinde
          if (n === total) console.log(`  ${total}/${total} frames · ${(n / el).toFixed(1)} fps`);
          return;
        }
        const bar = '█'.repeat(Math.round((n / total) * 30)).padEnd(30, '░');
        process.stdout.write(`\r  ${bar} ${n}/${total} frames · ${(n / el).toFixed(1)} fps `);
      };

      // Bitiş, evaluate dönüşünden değil WebSocket'ten beklenir (arka plan sekmelerinde dönüş gecikebiliyor).
      let watch = null;
      const got = await new Promise((res, rej) => {
        const all = [], told = new Set(), last1 = last * sub + 1; // ara karelerde son kare last × sub'dır
        let next = first * sub - (sub > 1 ? mix - 1 : 0), busy = 0;
        // Çöken sekme: elindeki (verilmiş ama gelmemiş) kareler çizen başka bir sekmeye hemen verilir, yoksa kuyruğa (redo) döner; yerine yeni
        // sekme açılır. Sıralı yazıcı eksik kareyi beklediğinden bu yapılmazsa render iletisiz, sonsuza kadar dururdu. Üçten çok çöküşte durulur.
        const redo = [], give = (ws, f) => { ws.out.add(f); ws.send(`frame ${f}`); beat = Date.now(); if (crashAt.delete(f)) { const p = workers.findLast((w) => !w.page.vithreeGone)?.page /* en son açılan: çökenin öldüğü haberi gecikse de yerine gelen sekme seçilir */; if (p) { p.vithreeGone = true; p.createCDPSession().then((c) => c.send('Page.navigate', { url: 'chrome://kill' })).catch(() => {}); } /* chrome://kill: süreç, bellek bitince olduğu gibi öldürülür. Page.crash GitHub'ın Linux makinesinde sekmeyi öldürmüyor, asılı bırakıyordu */ } }, alive = () => [...receiver.clients].filter((c) => c.drawing && c.readyState === 1);
        // Takılan sekme (kompozisyonda sonsuz döngü, yanıt vermeyen GPU) çökmez, bağlantısı da kapanmaz: beklenen kare `--stall` saniye (180) boyunca
        // gelmezse render o kareyi adıyla söyleyip durur. Süre her gelen karede ve her verilen karede yeniden başlar; --stall 0 hiç durmaz.
        let beat = Date.now();
        const stall = Math.max(0, parseFloat(opt.stall ?? process.env.VITHREE_STALL ?? 180)) * 1000;
        watch = stall ? setInterval(() => {
          const due = [...alive().flatMap((c) => [...c.out]), ...redo]; // redo: çöken sekmenin kareleri, yerine gelecek sekmeyi bekler (o da gelmeyebilir)
          if (due.length && Date.now() - beat > stall) { const a = Math.floor(Math.min(...due) / sub), b = Math.floor(Math.max(...due) / sub); rej(new Error(`no frame arrived in ${Math.round(stall / 1000)} s (waiting for frame ${a}${b > a ? ` to ${b}` : ''}): the tab that draws ${b > a ? 'them' : 'it'} is stuck (an endless loop in the composition, or a GPU that stopped answering). --stall <seconds> waits longer; --stall 0 waits for ever`)); }
        }, 500) : null;
        job = {
          beat() { beat = Date.now(); },
          grant(ws) { if (redo.length) give(ws, redo.shift()); else if (next < last1) give(ws, next++); else if (!told.has(ws)) { told.add(ws); ws.send('end'); } },
          done(s) { all.push(s); if (--busy === 0 && next >= last1 && !redo.length) res(all); },
          lost(ws) {
            const back = [...ws.out].sort((a, b) => a - b), open = alive().filter((c) => !told.has(c)); ws.out.clear(); busy--; beat = Date.now();
            if (++crashes > 3) return rej(new Error(`a browser tab stopped ${crashes} times while drawing (last near frame ${Math.floor((back[0] ?? next) / sub)}): the film may need more memory than this machine has free. Try --concurrency 1, or a smaller --scale`));
            console.error(`\n⚠ a browser tab stopped while drawing${back.length ? `; its ${back.length} frame${back.length === 1 ? ' is' : 's are'} drawn again` : ''}`);
            if (open.length) back.forEach((f, i) => give(open[i % open.length], f)); else redo.push(...back);
            if (next >= last1 && !redo.length) { if (busy === 0) res(all); return; } // kalan iş yok ya da çizenlerin elinde: yeni sekme gerekmez
            if (crashes > 1 && alive().length) { console.error(`  going on with ${alive().length} tab${alive().length === 1 ? '' : 's'}: fewer tabs need less memory`); return; } // ikinci çöküş rastlantı değildir: bellek yetmiyorsa aynı sayıda sekme yine çöker
            openWorker(info.hasAudio && alive().length > 0).then((w) => { workers.push(w); startOn?.(w); }, (e) => { if (!finished && !alive().length) rej(e); });
          },
        };
        late = rej;
        startOn = ({ page }) => {
          if (next >= last1 && !redo.length) return; // kare kalmadı: geç kalan sekmeye iş yok
          busy++;
          page.once('pageerror', (e) => rej(new Error(`${compId}: ${String(e.message).replace(/^Uncaught (Error: )?/, '')}`)));
          page.evaluate((n, l) => void window.__vithree.renderFrames(n, l).catch((e) => setTimeout(() => { throw e; })), sub, sub > 1 ? mix - 1 : 0).catch((e) => { if (!finished && !gone(page, e)) rej(e); });
        };
        for (const w of workers) if (!w.page.vithreeGone) startOn(w);
        ffDone.then(() => rej(new Error('ffmpeg stopped before the last frame')), rej); // kareler biterken ffmpeg hâlâ çalışıyor olmalı
      }).finally(() => { clearInterval(watch); job = startOn = null; }).catch(async (e) => { stopFf(); await Promise.race([ffDone.catch(() => {}), new Promise((r) => setTimeout(r, 4000))]); throw e; }); /* ffmpeg kapanmadan yarım dosya silinemez (Windows) */ // iş bitti ya da düştü: kapanan sekmeler artık "çöktü" sayılmaz; yarım videoyu ffmpeg tamamlamaya çalışmaz
      tWorkers = Date.now();
      await sink.chain;
      tFrames = Date.now();
      ffIn.end();
      await ffDone;
      feedKind = feed ? 'tcp' : 'stdin'; blocked += sink.blocked;
      return got;
    };
    let stats;
    try {
    if (patch) {
      const parts = [], made = [];
      try {
        for (const [i, [a, b]] of patch.ranges.entries()) {
          const file = `${out}.part${i}.mp4`;
          made.push(file);
          (stats ??= []).push(...await encode({ first: a, last: b, to: file, before: parts.reduce((n, p) => n + p.to - p.from + 1, 0) }));
          parts.push({ from: a, to: b, file });
        }
        spliceVideo({ file: patchFile, out, video: patch.video, parts, audio: patch.audio === 'new' ? { file: audioPath, filter: audioFilter } : patch.audio });
      } finally { for (const f of made) rmSync(f, { force: true }); }
    } else {
      // Önce geçici dosyaya, bitince asıl adına: yarıda kesilen render (Ctrl-C, çökme, iptal) önceki videoyu bozmaz, yarım dosyayı asıl adıyla bırakmaz.
      const draft = `${out.slice(0, out.length - extname(out).length)}.rendering${extname(out)}`, drop = () => { try { rmSync(draft, { force: true, maxRetries: 8, retryDelay: 120 }); } catch { /* kilitli dosya (Windows): çıkışı engellemez */ } };
      process.once('exit', drop);
      try { stats = await encode({ first, last, to: draft, sound: withAudio }); } catch (e) { drop(); throw e; }
      process.removeListener('exit', drop);
      try { renameSync(draft, out); } catch (e) { throw new Error(`the video is ready but ${out} could not be replaced (${e.code ?? e.message}; is it open in a player?). The new one is ${draft}`); }
    }
    } finally { finished = true; }
    if (prints) writeSidecar(out, prints); else rmSync(sidecarOf(out), { force: true }); // eski parmak izi artık bu dosyanın değil
    if (opt.debug && stats?.length) {
      const s = (ms) => (ms / 1000).toFixed(1);
      console.log(`\n  setup: ${s(tReady - t0)} s · tabs: ${s(tWorkers - tReady)} s · frames: ${s(tFrames - t0)} s · ffmpeg close: ${s(Date.now() - tFrames)} s`);
      console.log(`  start-up (dev server + Chrome): ${s(t0 - tStart)} s · audio + loudness: ${s(tRender - tReady)} s · rendering: ${s(tWorkers - tRender)} s at ${(total / ((tWorkers - tRender) / 1000)).toFixed(1)} fps · encoder held the frame queue for ${s(blocked)} s (${feedKind} feed) · DevTools network events ${quiet ? 'off' : 'still on (slow path)'}`);
    }
    if (captionsWanted) { /* altyazı dosyaları videonun yanına, aynı adla; --frames kesitinde zamanlar kesitin başından sayılır */
      const cut = opt.frames && !patch, files = writeCaptions(out.slice(0, out.length - extname(out).length), captionsWanted, info.captions, cut ? { from: first / info.fps, to: (last + 1) / info.fps } : {});
      console.log(files.length ? files.map((f) => `\n✔ ${f}`).join('') : `\n  no captions file: ${info.captions ? 'no line is spoken' : 'only screenplays have spoken lines'}${cut ? ' in these frames' : ''}`);
    }
    // Toplu üretimin kaydı için (cli/batch.js): bütün film yazıldıysa yolu ana sürece bildirilir. --frames ile çizilen parça film değildir.
    STOP.say = null;
    if (process.env.VITHREE_DONE && (patch || opt.frames == null)) try { writeFileSync(process.env.VITHREE_DONE, out); } catch { /* bildirilemedi: --resume bu videoyu yeniden çizer */ }
    if (!stats?.length) { console.log(`✔ ${out}  (${((Date.now() - t0) / 1000).toFixed(1)} s)`); return; } // yalnız ses değişti
    const sum = stats.reduce((a, s) => ({ draw: a.draw + s.draw, read: a.read + s.read, wait: a.wait + s.wait, frames: a.frames + s.frames }));
    const per = (v) => (v / sum.frames).toFixed(1);
    console.log(`\n✔ ${out}  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    console.log(`  per frame avg: draw ${per(sum.draw)} ms · GPU wait+readback ${per(sum.read)} ms · waiting for the encoder ${per(sum.wait)} ms · ${stats.length} tab${stats.length > 1 ? 's' : ''}`);
  } finally {
    if (ownChrome) await closeBrowser(browser); else { await tabs.close().catch(() => {}); await browser.disconnect().catch(() => {}); }
    await server.close().catch(() => {});
    for (const c of receiver.clients) c.terminate();
    receiver.close();
    if (audioPath) rmSync(audioPath, { force: true });
  }
}

/** Çıktı biçimleri: ffmpeg'e giden video ve ses seçenekleri. vf: kare süzgeçleri (yuv420p'ye çevrildikten sonra). */
/** --debug: kurulumun nereye gittiği ve kalıcı bellekten ne geldiği (still, lint, render). */
function setupReport(I) {
  if (I.stages?.length) { const sum = new Map(); for (const [k, ms] of I.stages) sum.set(k, (sum.get(k) ?? 0) + ms); console.log(`  set-up: ${[...sum].filter(([, ms]) => ms >= 50).map(([k, ms]) => `${k} ${(ms / 1000).toFixed(1)} s`).join(' · ')}`); }
  if (I.cache) { const NAMES = { nets: 'meshes', bake: 'room light', volume: 'light volumes', audio: 'sound', shot: 'shots', expo: 'exposures', face: 'faces', 'face-ao': 'face shading' }, L = Object.entries(I.cache).map(([k, [r, b]]) => `${NAMES[k] ?? k} ${r} read${b ? `, ${b} built` : ''}`); if (I.soundNote) L.push(`sound ${I.soundNote}`); if (L.length) console.log(`  build cache: ${L.join(' · ')}`); }
}
/**
 * Bu makinede çalışan donanım H.264 kodlayıcısının ffmpeg argümanları ya da null. Listede görünmek yetmez (ekran kartı olmayan makinede
 * nvenc de listelenir): her aday küçük bir denemeyle sınanır. --crf yaklaşık aynı kaliteye çevrilir.
 */
function hardwareEncoder(opt, info) {
  const crf = Number(opt.crf ?? 19), list = spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout ?? '';
  const rate = `${Math.max(1, Math.round((info.width * info.height * info.fps * 0.13 * Math.pow(2, (19 - crf) / 6)) / 1e6))}M`;
  const tries = [
    ['h264_videotoolbox', '-q:v', String(Math.round(Math.min(100, Math.max(1, 65 - (crf - 19) * 2.5))))], // Apple Silicon: sabit kalite
    ['h264_videotoolbox', '-b:v', rate],                                                                 // Intel Mac: bit hızı
    ['h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', String(crf + 2), '-b:v', '0'],
    ['h264_qsv', '-global_quality', String(crf + 2)],
    ['h264_amf', '-rc', 'cqp', '-qp_i', String(crf), '-qp_p', String(crf + 2)],
  ];
  for (const t of tries) {
    if (!new RegExp(`\\b${t[0]}\\b`).test(list)) continue;
    const args = ['-c:v', ...t, '-pix_fmt', 'yuv420p'], r = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=gray:s=640x360:r=30:d=0.2', ...args, '-f', 'null', '-'], { encoding: 'utf8' });
    if (r.status === 0) return args;
  }
  return null;
}
const FORMATS = {
  mp4: { vf: () => [], video: (o) => ['-c:v', 'libx264', '-preset', o.preset ?? 'faster', '-crf', String(o.crf ?? 19)], audio: ['-c:a', 'aac', '-b:a', '256k'], tail: ['-movflags', '+faststart'] },
  webm: { alpha: 'yuva420p', vf: () => [], video: (o, info) => ['-c:v', 'libvpx-vp9', '-crf', String(o.crf ?? 30), '-b:v', '0', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '2', '-pix_fmt', info?.alpha ? 'yuva420p' : 'yuv420p', ...(info?.alpha ? ['-auto-alt-ref', '0'] : [])], audio: ['-c:a', 'libopus', '-b:a', '160k'], tail: [] },
  mov: { alpha: 'yuva444p10le', vf: () => [], video: (o, info) => (info?.alpha ? ['-c:v', 'prores_ks', '-profile:v', '4444', '-vendor', 'apl0', '-pix_fmt', 'yuva444p10le'] : ['-c:v', 'prores_ks', '-profile:v', '3', '-vendor', 'apl0', '-pix_fmt', 'yuv422p10le']), audio: ['-c:a', 'pcm_s16le'], tail: [] },
  gif: { gif: true, vf: (info, o) => [`fps=${Math.min(info.fps, Number(o.fps ?? 15))}`, ...(info.width > 720 && !o.scale ? ['scale=720:-2:flags=lanczos'] : []), 'split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4'], video: () => ['-loop', '0'], audio: null, tail: [] },
};

main().then(() => process.exit()) // çıkış kodu: process.exitCode (lint) ya da 0
  .catch((e) => {
  console.error('\n✖', e.message);
  process.exit(1);
});
