// PROMO — vithree'yi anlatan İngilizce tanıtım filmi. Bu film de bir vithree kompozisyonu:
// repodaki filmlerin render'ları sahnenin içinde ekranlarda oynar (loadClip), yazılar bir 2B tuvalde çizilir.
// Kurgu, anlatım kaydındaki söz parçalarının zamanlarına göre kesilir (films/voices/promo/timing.json).
// Hazırlık: filmleri render edin, sonra `sh scripts/promo-clips.sh` ve `node scripts/promo-voice.mjs films/voices/promo`.
// 4K: `sh scripts/promo-clips.sh 4k`, sonra `render promo --scale 2`. Kadrajı dolduran çekimler o zaman 4K çizilmiş parçalardan gelir
// (public/promo/4k/, yalnızca kullanılan kare aralıkları); küçük görünenler (duvar, pencereler) 1080p klipte kalır.
// Anlatım ElevenLabs, müzik Suno ile üretildi; görüntünün her karesi bu dosyadan çıkar.
import * as THREE from 'three';
import interBlack from '@fontsource/inter/files/inter-latin-900-normal.woff?url';
import interBold from '@fontsource/inter/files/inter-latin-700-normal.woff?url';
import monoBold from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff?url';
import { defineComposition, loadFont, loadClip, loadAudio, clamp, smoothstep } from 'vithree';
import { createBand } from 'vithree/kit';
import timing from '../../films/voices/promo/timing.json';
import voiceUrl from '../../films/voices/promo/narration-tight.mp3?url';
import musicUrl from '../../films/music/frame-zero.mp3?url';

const FPS = 30, SECONDS = timing.duration + 3.4, FRAMES = Math.round(FPS * SECONDS);
// Müzik: 167.75 BPM, ilk vuruş dosyada 0.345 sn'de. Parça 28 sn olduğu için ölçü sınırlarından parçalar hâlinde çalınır.
const BAR = 240 / 167.75, M_SKIP = 0.2, BEAT0 = 0.345 - M_SKIP, BEAT2 = BAR / 2, BEAT = BAR / 4;
const SEG = timing.segments, S = (i) => SEG[i].t0, E = (i) => SEG[i].t1;

const INK = '#f4f2ee', HOT = '#ff5d3b', SUN = '#ffc247', MINT = '#5ee6c4', PANEL = 'rgba(13,13,20,0.93)';
const SANS = 'Inter, sans-serif', MONO = 'Mono, monospace';
const VH = 2 * 10 * Math.tan(THREE.MathUtils.degToRad(15)), PX = 1080 / VH;   // z=0 düzleminde görünen yükseklik ve birim başına piksel

const CLIPS = ['snowflake', 'apple-thief', 'starry-night', 'great-wave', 'golden-tree', 'first-light', 'after-dark',
  'product-launch', 'product-launch-reel', 'product-launch-square', 'reel', 'forest-friends', 'midnight-snack', 'the-guest', 'come-in', 'asli', 'cold-pour', 'flask',
  'website-launch', 'open-water', 'orbital-dawn', 'deep-forest', 'welcome-ada', 'welcome-omar', 'welcome-mei', 'welcome-lena'];
const WALL = ['after-dark', 'forest-friends', 'asli', 'starry-night', 'the-guest', 'orbital-dawn', 'midnight-snack', 'snowflake', 'open-water', 'cold-pour',
  'come-in', 'first-light', 'website-launch', 'apple-thief', 'deep-forest'];
const SOURCE = Object.fromEntries(['after-dark', 'first-light', 'deep-forest', 'open-water', 'orbital-dawn'].map((n) => [n, `src/compositions/${n}.js`]));
const sourceOf = (n) => SOURCE[n] ?? `films/${n}.json`;

// Altyazı: her söz parçası birkaç sözcüklük öbeklere bölünür; sözcük zamanları parçanın süresine harf sayısıyla dağıtılır.
const CAPTIONS = [
  ['Every frame', 'of this video', 'was drawn by code.', 'No camera.', 'No editing software.'],
  ['This is', 'vithree.'],
  ['Open source,', 'and free.'],
  ['Need a cartoon?'],
  ['Write a short', 'JSON file.'],
  ['Characters walk,', 'talk and act.'],
  ['Their lips follow', 'every word.'],
  ['Put them', 'in a real place.'],
  ['A forest', 'at dawn.'],
  ['A kitchen', 'at midnight.'],
  ['A street', 'in the rain.'],
  ['They open doors,', 'sit down,', 'and pick things up.'],
  ['One line turns', 'the whole film', 'into a painting.'],
  ['Need a world', 'instead?'],
  ['Mountains.'],
  ['Oceans.'],
  ['A city of', 'five thousand buildings.'],
  ['A planet,', 'seen from orbit.'],
  ['All of it', 'generated.'],
  ['No model files.'],
  ['Selling something?'],
  ['Shoot it', 'on a light stage,', 'with real glass,', 'liquid', 'and metal.'],
  ['Describe a product', 'in a few lines', 'of text,'],
  ['and it gets built.'],
  ['Point it', 'at your website,', 'and it films', 'your app.'],
  ['Nineteen templates.'],
  ['One file renders', 'wide, vertical', 'and square.'],
  ['One spreadsheet', 'becomes a thousand', 'personal videos.'],
  ['And it checks', 'its own work.'],
  ['A linter catches', 'hidden faces,'],
  ['sliding feet', 'and clipped text.'],
  ['The best part?'],
  ['Ask your AI agent', 'for a video.'],
  ['It writes the file,', 'looks at the frames,', 'and renders it.'],
  ['By the way,', 'this video is', 'a vithree film too.'],
  ['The code', 'is on GitHub.'],
  ['Leave a star.'],
];
if (CAPTIONS.length !== SEG.length) throw new Error(`promo: ${CAPTIONS.length} altyazı, ${SEG.length} söz parçası: kayıt değiştiyse CAPTIONS'ı yeniden eşleyin`);
const CHUNKS = [];
CAPTIONS.forEach((chunks, i) => {
  const words = chunks.flatMap((c, k) => c.split(' ').map((w) => ({ w, k })));
  const wt = words.map((x) => x.w.length + 2 + (/[.,?]/.test(x.w) ? 2 : 0)), sum = wt.reduce((a, b) => a + b, 0);
  let acc = 0;
  for (const [j, x] of words.entries()) { x.t = S(i) + ((E(i) - S(i)) * acc) / sum; acc += wt[j]; }
  chunks.forEach((c, k) => {
    const ws = words.filter((x) => x.k === k);
    CHUNKS.push({ t0: ws[0].t, words: ws, end: E(i) + 0.22 });
  });
});
CHUNKS.forEach((c, i) => { c.t1 = Math.min(c.end, CHUNKS[i + 1]?.t0 ?? 1e9); });
/** i. söz parçasında `word` ile başlayan sözcüğün söylendiği an (yaklaşık). */
const at = (i, word) => { for (const c of CHUNKS) for (const x of c.words) if (x.t >= S(i) - 1e-6 && x.t <= E(i) && x.w.startsWith(word)) return x.t; return S(i); };

const pop = (u) => { u = clamp(u); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (u - 1) ** 3 + c1 * (u - 1) ** 2; };
const ease = (u) => { u = clamp(u); return u * u * (3 - 2 * u); };
const out3 = (u) => 1 - (1 - clamp(u)) ** 3;
const en = new Intl.NumberFormat('en-US');

const CODE = [
  '{',
  '  "set": { "preset": "forest", "season": "winter", "weather": "snow" },',
  '  "cast": {',
  '    "ela":  { "kind": "person", "age": "child", "hat": "beanie" },',
  '    "nana": { "kind": "person", "age": "elder" }',
  '  },',
  '  "script": [',
  '    { "shot": "wide", "ela": ["walk", { "to": [-1, 0.1] }] },',
  '    { "shot": "two:ela,nana", "ela": ["say", "Nana! It is snowing!"] },',
  '    { "shot": "medium:nana", "nana": ["say", "So it is, little one."] },',
  '    { "shot": "close:ela", "ela": ["say", "No two are the same?"] },',
  '    { "shot": "medium:ela", "ela": "think" },',
  '    { "shot": "wide", "nana": ["hug", "ela"], "for": 3 }',
  '  ]',
  '}',
];
const SHAPE = [
  '"product": { "kind": "model", "shape": "',
  '  body = revolve([(0,0),(0.032,0),(0.036,0.10),',
  '    (0.030,0.125),(0.014,0.14),(0,0.165)])',
  '    | mat(glass, transmission=0.9)',
  '  cap = cyl(0.017, 0.022, z0=0.165)',
  '    | bevel(top_rim, 0.003)',
  '    | mat(gold, metallic=1)',
  '" }',
];
const ROWS = ['Ada', 'Omar', 'Mei', 'Lena'];

export default defineComposition({
  id: 'promo', width: 1920, height: 1080, fps: FPS, durationInFrames: FRAMES,

  async audio(ctx) {
    const band = createBand(ctx, { reverb: 0.15 });
    const music = await loadAudio(ctx, musicUrl), voice = await loadAudio(ctx, voiceUrl);
    // Müzik parçaları: [başlangıç anı, dosyadaki yer, süre]. Ekler ölçü başına denk gelir, 10 ms'lik geçişle.
    const a = BEAT0 + 10 * BAR, b = a + 12 * BAR, c = b + 18 * BAR, end = SECONDS - 0.05;
    for (const [t, off, dur] of [[0, M_SKIP, a + 0.01], [a - 0.01, 0.335, 12 * BAR + 0.02], [b - 0.01, 0.335, 18 * BAR + 0.02], [c - 0.01, 0.335, end - c]]) {
      const src = ctx.createBufferSource(), g = ctx.createGain(), t1 = Math.min(t + dur, end);
      src.buffer = music;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9, t + 0.01);
      const fade = t1 >= end - 1e-3 ? 1.6 : 0.01;                       // son parça filmin sonunda yavaşça söner
      g.gain.setValueAtTime(0.9, t1 - fade); g.gain.linearRampToValueAtTime(0, t1);
      src.connect(g).connect(band.buses.musicLevel);
      src.start(t, off, dur);
    }
    band.duckMusic([[0.25, E(SEG.length - 1) + 0.1]], 0.3);
    const vs = ctx.createBufferSource(), vg = ctx.createGain();
    vs.buffer = voice; vg.gain.value = 1.5;
    vs.connect(vg).connect(band.buses.master);
    vs.start(0);
    const { sfx } = band;
    for (const t of CUTS) sfx.whoosh(t - 0.2, t + 0.06, 0.13, 500, 6000);
    sfx.impact(at(1, 'vithree'), 0.45);
    for (const t of [S(2), at(2, 'and'), S(8), S(9), S(10), at(11, 'doors'), at(11, 'sit'), at(11, 'pick'), S(14), S(15), S(16), S(17), at(21, 'glass'), at(21, 'liquid'), at(21, 'and'), S(23), S(25),
      at(26, 'wide'), at(26, 'vertical'), at(26, 'and'), ...ROWS.map((_, i) => S(27) + 0.35 + i * 0.4), S(29), S(30), S(35) + 0.3]) sfx.pop(t, 700, 0.6);
    sfx.sparkle(STAR_T, 8, 0.6); sfx.impact(STAR_T, 0.35);
  },

  async setup({ renderer, width, height }) {
    await Promise.all([loadFont('Inter', interBlack, { weight: '900' }), loadFont('Inter', interBold, { weight: '700' }), loadFont('Mono', monoBold, { weight: '700' })]);
    const clips = Object.fromEntries(await Promise.all(CLIPS.map(async (n) => [n, await loadClip(`/promo/${n}.mp4`, { fps: FPS })])));

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, width / height, 0.1, 200);
    camera.position.set(0, 0, 10);

    // Arka plan: koyu zemin üstünde yavaş gezen iki renk lekesi ve ince bir nokta ızgarası.
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(80, 45), new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } }, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uTime; varying vec2 vUv;
        void main(){
          vec2 p = (vUv - 0.5) * vec2(16.0 / 9.0, 1.0) * 2.6;
          vec3 c = vec3(0.0035, 0.0035, 0.007);
          vec2 a = vec2(sin(uTime * 0.21) * 0.9, cos(uTime * 0.17) * 0.4), b = vec2(cos(uTime * 0.13) * 1.0, sin(uTime * 0.19) * 0.5);
          c += vec3(0.32, 0.02, 0.18) * exp(-2.2 * dot(p - a, p - a)) + vec3(0.02, 0.16, 0.48) * exp(-1.8 * dot(p + b, p + b)) + vec3(0.25, 0.10, 0.0) * exp(-6.0 * dot(p - b * 0.6, p - b * 0.6));
          vec2 g = fract(p * 9.0 + vec2(uTime * 0.05, 0.0)) - 0.5;
          c += 0.03 * smoothstep(0.07, 0.03, length(g));
          gl_FragColor = vec4(c, 1.0);
        }`,
    }));
    bg.position.z = -30; bg.renderOrder = -10;
    scene.add(bg);

    // Ekran: bir klibi gösteren, köşeleri yuvarlatılabilen düzlem. uWipe soldan sağa açılmayı sağlar.
    const makeScreen = () => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
        uniforms: { map: { value: null }, uOpacity: { value: 1 }, uWipe: { value: 1 }, uBright: { value: 1 }, uRadius: { value: 0 }, uAspect: { value: 16 / 9 } },
        transparent: true, depthTest: false, depthWrite: false,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform sampler2D map; uniform float uOpacity, uWipe, uBright, uRadius, uAspect; varying vec2 vUv;
          void main(){
            if (vUv.x > uWipe) discard;
            vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0), b = vec2(uAspect, 1.0) * 0.5 - uRadius;
            float d = length(max(abs(p) - b, 0.0)) - uRadius, aa = fwidth(d) + 1e-5;
            float a = uRadius > 0.0 ? 1.0 - smoothstep(-aa, aa, d) : 1.0;
            vec3 c = texture2D(map, vUv).rgb * uBright;
            if (uRadius > 0.0) c = mix(c, vec3(1.0), 0.35 * smoothstep(-0.012, -0.004, d));   // ince açık kenar
            gl_FragColor = vec4(c, a * uOpacity);
          }`,
      }));
      m.visible = false;
      scene.add(m);
      return m;
    };
    const pool = Array.from({ length: 18 }, makeScreen);

    // Büyük klipler: 1080p'den büyük çizerken, public/promo/4k/clips.json içinde adı geçen kliplerin 4K parçaları da yüklenir.
    // Dosya yoksa (ya da 1080p çiziliyorsa) hiçbir şey değişmez: her çekim 1080p klipten gelir.
    const hi = {};
    let parted = false;
    if (height > 1080) {
      const list = await fetch('/promo/4k/clips.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (!list?.clips) console.warn(`promo: drawing at ${width}×${height} from 1080p clips, so full-frame shots are enlarged; run "sh scripts/promo-clips.sh 4k" first`);
      else parted = true;
      if (parted) await Promise.all(Object.entries(list.clips).filter(([n]) => clips[n]).map(async ([n, c]) => { hi[n] = await loadClip(`/promo/4k/${c.file}`, { fps: FPS, parts: c.parts }); }));
    }
    /** Bu çekim klibi kendi boyundan büyük mü gösteriyor? (ekrandaki yükseklik, piksel) */
    const enlarged = (u) => ((u.h * u.s) / VH) * (10 / (10 - u.z)) * height > clips[u.name].height * 1.1;

    // Son geçiş: sahne (doğrusal) sRGB'ye çevrilir, üstüne 2B tuval bindirilir.
    const rt = new THREE.WebGLRenderTarget(width, height, { samples: 4, type: THREE.HalfFloatType });
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const g = canvas.getContext('2d');
    const hudTex = new THREE.CanvasTexture(canvas);
    hudTex.colorSpace = THREE.NoColorSpace; hudTex.minFilter = hudTex.magFilter = THREE.LinearFilter; hudTex.generateMipmaps = false;
    const post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { tScene: { value: rt.texture }, tHud: { value: hudTex }, uFlash: { value: 0 }, uFade: { value: 1 }, uVig: { value: 0.5 }, uCut: { value: 0 }, uKind: { value: 0 }, uTime: { value: 0 } },
      depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      // Geçişler kesimin iki yanında uCut ile açılır: 0 = merkezden hız bulanıklığı, 1 = yatay savrulma, 2 = kayan şeritler (glitch); hepsinde renk kanalları ayrışır.
      // Sonra parlak yerlerden taşan ışık (bloom), doygunluk ve kontrast, hafif gren. Yazı katmanı bunların üstüne, keskin biner.
      fragmentShader: `uniform sampler2D tScene, tHud; uniform float uFlash, uFade, uVig, uCut, uKind, uTime; varying vec2 vUv;
        vec3 oetf(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
        vec3 scn(vec2 uv){ return texture2D(tScene, clamp(uv, 0.0, 1.0)).rgb; }
        float rnd(float x){ return fract(sin(x * 91.7) * 43758.5453); }
        void main(){
          vec2 uv = vUv, d = vUv - 0.5;
          if (uKind > 1.5 && uCut > 0.02) { float band = floor(uv.y * 16.0), r = rnd(band + floor(uTime * 30.0) * 13.1); uv.x += (r - 0.5) * 0.22 * uCut * step(0.5, r); }
          vec2 dir = uKind < 0.5 ? d * 0.28 : uKind < 1.5 ? vec2(0.2, 0.0) : d * 0.06;
          float ca = 0.016 * uCut + 0.0012;
          vec3 c = vec3(0.0);
          for (int i = 0; i < 12; i++) { vec2 o = dir * (float(i) / 11.0 - 0.5) * uCut; c += vec3(scn(uv + o + d * ca).r, scn(uv + o).g, scn(uv + o - d * ca).b); }
          c /= 12.0;
          vec3 glow = vec3(0.0);
          for (int i = 0; i < 16; i++) { float a = float(i) * 2.39996, r = 0.005 + 0.0032 * float(i); glow += max(scn(uv + vec2(cos(a), sin(a) * 1.78) * r) - 0.78, 0.0); }
          c += glow / 16.0 * 1.3;
          c = oetf(clamp(c, 0.0, 1.0));
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(vec3(l), c, 1.3);
          c = mix(c, c * c * (3.0 - 2.0 * c), 0.5);
          c += vec3(-0.012, 0.0, 0.024) * (1.0 - l); c *= mix(vec3(1.0), vec3(1.04, 1.0, 0.95), l);
          float ang = atan(d.y, d.x), ln = pow(abs(sin(ang * 38.0 + sin(ang * 7.0) * 3.0)), 26.0) * smoothstep(0.22, 0.7, length(d));
          c += ln * 0.55 * uCut * (1.0 - step(0.5, uKind));
          c += vec3(0.45, 0.7, 1.0) * uFlash * 1.4 * exp(-abs(d.y) * 38.0);
          c *= 1.0 - uVig * dot(d, d) * 1.5;
          c += (fract(sin(dot(gl_FragCoord.xy + uTime * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.035;
          vec4 h = texture2D(tHud, vUv);
          c = mix(clamp(c, 0.0, 1.0), h.rgb, h.a) + uFlash;
          gl_FragColor = vec4(c * uFade, 1.0);
        }`,
    }));
    const postScene = new THREE.Scene(), postCam = new THREE.Camera();
    postScene.add(post);

    // ---- 2B çizim yardımcıları (koordinatlar 1920×1080 üzerinden) ----
    const rr = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
    const text = (s, x, y, font, color, align = 'left') => { g.font = font; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(s, x, y); };
    const scaled = (cx, cy, s, fn, alpha = 1) => { if (s <= 0.001 || alpha <= 0.001) return; g.save(); g.globalAlpha *= alpha; g.translate(cx, cy); g.scale(s, s); g.translate(-cx, -cy); fn(); g.restore(); };
    /** Koyu zeminli etiket. `u` 0→1 giriş canlandırması. */
    const pill = (s, cx, cy, { size = 34, font = MONO, bg = PANEL, fg = INK, u = 1, weight = 700, padX = 0.7, line = 'rgba(255,255,255,0.14)' } = {}) => {
      g.font = `${weight} ${size}px ${font}`;
      const w = g.measureText(s).width + size * padX * 2, h = size * 1.9;
      scaled(cx, cy, pop(u), () => {
        rr(cx - w / 2, cy - h / 2, w, h, h / 2); g.fillStyle = bg; g.fill();
        if (line) { g.lineWidth = 2; g.strokeStyle = line; g.stroke(); }
        text(s, cx, cy + size * 0.04, `${weight} ${size}px ${font}`, fg, 'center');
      }, clamp(u * 3));
      return w;
    };
    const check = (cx, cy, r, color) => { g.beginPath(); g.moveTo(cx - r * 0.55, cy); g.lineTo(cx - r * 0.12, cy + r * 0.42); g.lineTo(cx + r * 0.6, cy - r * 0.4); g.lineWidth = r * 0.3; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = color; g.stroke(); };
    const star = (cx, cy, r, color, fill = true) => {
      g.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.44 : r; g.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); }
      g.closePath();
      if (fill) { g.fillStyle = color; g.fill(); } else { g.lineWidth = r * 0.16; g.lineJoin = 'round'; g.strokeStyle = color; g.stroke(); }
    };
    /** Renklendirilmiş JSON; yalnızca ilk `n` karakter yazılır. Yazılan son konumu döndürür. */
    const code = (lines, n, x, y, size, lh, numbers = true) => {
      g.font = `700 ${size}px ${MONO}`; g.textAlign = 'left'; g.textBaseline = 'middle';
      const cw = g.measureText('M').width;
      let left = n, cur = null;
      for (const [i, ln] of lines.entries()) {
        if (left <= 0) break;
        if (numbers) { g.fillStyle = 'rgba(244,242,238,0.25)'; g.textAlign = 'right'; g.fillText(String(i + 1), x - cw * 1.2, y + i * lh); g.textAlign = 'left'; }
        let col = 0;
        for (const m of ln.matchAll(/"[^"]*"(?=\s*:)|"[^"]*"|[{}[\],:]|[^"{}[\],:]+/g)) {
          const tok = m[0].slice(0, Math.max(0, left));
          g.fillStyle = /^"/.test(m[0]) ? (ln.slice(m.index + m[0].length).match(/^\s*:/) ? MINT : SUN) : /[{}[\],:]/.test(m[0]) ? 'rgba(244,242,238,0.55)' : INK;
          g.fillText(tok, x + col * cw, y + i * lh);
          col += m[0].length; left -= m[0].length;
          cur = [x + Math.min(col, col + left) * cw, y + i * lh];
          if (left <= 0) break;
        }
      }
      return cur;
    };
    const windowPanel = (x, y, w, h, title) => {
      g.save(); g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 60; g.shadowOffsetY = 20;
      rr(x, y, w, h, 22); g.fillStyle = PANEL; g.fill(); g.restore();
      g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.12)'; rr(x, y, w, h, 22); g.stroke();
      for (const [i, c] of ['#ff5f57', '#febc2e', '#28c840'].entries()) { g.beginPath(); g.arc(x + 34 + i * 28, y + 32, 8, 0, 7); g.fillStyle = c; g.fill(); }
      text(title, x + w / 2, y + 33, `700 24px ${MONO}`, 'rgba(244,242,238,0.6)', 'center');
      g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(x, y + 62, w, 2);
    };
    const logo = (cx, cy, size, u) => scaled(cx, cy, pop(u), () => {
      g.font = `900 ${size}px ${SANS}`; g.textBaseline = 'middle'; g.textAlign = 'left';
      g.letterSpacing = `${-size * 0.035}px`;
      const w1 = g.measureText('vi').width, w2 = g.measureText('three').width, x = cx - (w1 + w2) / 2;
      g.save(); g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = size * 0.25; g.shadowOffsetY = size * 0.05;
      g.fillStyle = INK; g.fillText('vi', x, cy); g.fillStyle = HOT; g.fillText('three', x + w1, cy);
      g.restore(); g.letterSpacing = '0px';
    }, clamp(u * 4));
    const counter = (value, label, x, y, u, size = 170) => scaled(x + 200, y, pop(u), () => {
      g.save(); g.shadowColor = 'rgba(0,0,0,0.7)'; g.shadowBlur = 40; g.shadowOffsetY = 8;
      text(en.format(value), x, y, `900 ${size}px ${SANS}`, INK);
      const w = g.measureText(en.format(value)).width;
      text(label, x + w + size * 0.16, y + size * 0.17, `900 ${size * 0.42}px ${SANS}`, SUN);
      g.restore();
    }, clamp(u * 4));
    const caption = (t) => {
      const c = CHUNKS.find((k) => t >= k.t0 && t < k.t1);
      if (!c) return;
      const size = 86, font = `900 ${size}px ${SANS}`;
      g.font = font; g.letterSpacing = '-1px';
      const sp = size * 0.3, ws = c.words.map((x) => g.measureText(x.w).width), total = ws.reduce((a, b) => a + b, 0) + sp * (ws.length - 1);
      const cy = 918, s = 0.86 + 0.14 * pop((t - c.t0) / 0.13);
      g.save(); g.translate(960, cy); g.scale(s, s); g.translate(-960, -cy);
      g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      let x = 960 - total / 2;
      const draw = (stroke) => { let xx = x; for (const [i, w] of c.words.entries()) {
        const on = t >= w.t && (i === c.words.length - 1 || t < c.words[i + 1].t);
        if (stroke) { g.lineWidth = 20; g.strokeStyle = 'rgba(8,8,14,0.96)'; g.strokeText(w.w, xx, cy); }
        else { g.fillStyle = on ? SUN : t >= w.t ? INK : 'rgba(244,242,238,0.55)'; g.fillText(w.w, xx, cy); }
        xx += ws[i] + sp;
      } };
      g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 24; g.shadowOffsetY = 8; draw(true);
      g.shadowColor = 'transparent'; draw(false);
      g.restore(); g.letterSpacing = '0px';
    };
    /** Yazının arkasına yumuşak, koyu bir leke: kalabalık görüntünün üstünde okunurluk için. */
    const veil = (cx, cy, a) => { if (a <= 0) return; const gr = g.createRadialGradient(cx, cy, 0, cx, cy, 900); gr.addColorStop(0, `rgba(8,8,14,${a})`); gr.addColorStop(0.55, `rgba(8,8,14,${a * 0.75})`); gr.addColorStop(1, 'rgba(8,8,14,0)'); g.fillStyle = gr; g.fillRect(0, 0, 1920, 1080); };
    /** Dünya koordinatını (z=0 düzlemi) tuval pikseline çevirir. */
    const px = (x, y) => [960 + x * PX, 540 - y * PX];

    // ---- Kurgu: her sahne, ekranları yerleştirir ve 2B çizim işlerini sıraya koyar ----
    let used, hud, fx;
    const show = (name, o = {}) => { used.push({ name, x: 0, y: 0, z: 0, h: VH, rx: 0, ry: 0, rz: 0, s: 1, time: 0, opacity: 1, radius: 0, wipe: 1, bright: 1, ...o }); };
    const full = (name, time, tl, o = {}) => show(name, { time, s: 1.03 + 0.012 * tl + 0.05 * Math.exp(-tl * 9), ...o });
    const wall = (t, tl, bright, spread = 1, skip = null) => {
      WALL.forEach((n, i) => {
        if (n === skip) return;                         // ön planda da oynayan klip duvarda yer almaz: tek video tek kare gösterir
        const col = i % 5, row = Math.floor(i / 5), u = out3((tl - 0.02 * ((i * 7) % 15)) / 0.55);
        show(n, { x: (col - 2) * 3.6 * spread + Math.sin(t * 0.25) * 0.5, y: (1 - row) * 2.08 * spread, z: -4 - (1 - u) * 14, h: 1.86, ry: -0.1 + Math.sin(t * 0.2) * 0.05,
          radius: 0.05, time: t * 1 + i * 1.7, opacity: u, bright: bright * (0.75 + 0.25 * u) });
      });
    };

    const cutTo = (n, off, c, t) => { full(n, off + (t - c), t - c); const e = Math.exp(-(t - c) * 11); fx.flash = Math.max(fx.flash, 0.3 * Math.exp(-(t - c) * 16)); if (e > fx.cut) { fx.cut = e; fx.kind = Math.round(c * 7) % 3; } fx.src = n; };
    const tag = (s, u, y = 150) => { g.font = `700 50px ${MONO}`; const w = g.measureText(s).width + 84; scaled(960, y, pop(u), () => { rr(960 - w / 2, y - 50, w, 100, 26); g.fillStyle = PANEL; g.fill(); g.lineWidth = 3; g.strokeStyle = SUN; g.stroke(); code([s], 999, 960 - w / 2 + 42, y + 2, 50, 0, false); }, clamp(u * 3)); };
    // Kanca çekimleri: [klip, klipteki yer (sn), başladığı vuruş]. İlk dördü ikişer vuruş, son dördü birer vuruş sürer: kurgu logoya doğru hızlanır
    // ve sekiz çekimin hepsi ad sahnesinden (S(1) - 0.2) önce kendi vuruşunu alır.
    const HOOK = [['after-dark', 6.2, 0], ['snowflake', 9.2, 2], ['asli', 2.6, 4], ['orbital-dawn', 4, 6], ['apple-thief', 7.3, 8], ['open-water', 5, 9], ['the-guest', 4.2, 10], ['first-light', 5, 11]];
    if (BEAT0 + HOOK[HOOK.length - 1][2] * BEAT + BEAT * 0.9 > S(1) - 0.2) throw new Error('promo: kancanın son çekimine vuruş kalmıyor: anlatım kısaldıysa HOOK vuruşlarını yeniden dizin');
    const scenes = [
      // 0 — Kanca: vuruşla kesilen tam ekran görüntüler.
      [0, (tl, t) => {
        let k = 0; while (k + 1 < HOOK.length && t >= BEAT0 + HOOK[k + 1][2] * BEAT) k++;
        const cut = k ? BEAT0 + HOOK[k][2] * BEAT : 0, [n, off] = HOOK[k];
        full(n, off + (t - cut), t - cut, { rz: (k % 2 ? 1 : -1) * 0.008 });
        if (k) { fx.flash = Math.max(fx.flash, 0.3 * Math.exp(-(t - cut) * 16)); fx.cut = Math.exp(-(t - cut) * 11); fx.kind = k % 3; }
        fx.src = n;
      }],
      // 1 — Ad: ekran duvarı ve logo.
      [S(1) - 0.2, (tl, t) => {
        wall(t, tl, 0.3);
        const tv = at(1, 'vithree') - 0.05, ta = S(2), tu = at(2, 'and');
        hud.push(() => {
          veil(960, 470, 0.72 * clamp((t - tv + 0.2) / 0.3));
          logo(960, 420, 320, (t - tv) / 0.3);
          pill('open source', 700, 668, { size: 54, font: SANS, weight: 900, u: (t - ta) / 0.25, bg: MINT, fg: '#0b0b10', line: null });
          pill('MIT', 1010, 668, { size: 54, font: SANS, weight: 900, u: (t - ta - 0.15) / 0.25, bg: INK, fg: '#0b0b10', line: null });
          pill('free', 1210, 668, { size: 54, font: SANS, weight: 900, u: (t - tu) / 0.25, bg: SUN, fg: '#0b0b10', line: null });
        });
      }],
      // 3 — Soru.
      [S(3) - 0.15, (tl) => { full('snowflake', 13.7 + tl, tl); fx.src = 'snowflake'; }],
      // 4 — JSON: solda yazılan dosya, sağda ondan çıkan film.
      [S(4) - 0.12, (tl) => {
        const u = out3(tl / 0.4);
        show('snowflake', { x: 2.78 + (1 - u) * 3, y: 0.35, h: 2.0, ry: -0.2, radius: 0.045, time: 4.2 + tl, opacity: u });
        hud.push(() => {
          g.save(); g.translate(-(1 - u) * 500, 0); g.globalAlpha = u;
          windowPanel(40, 96, 1010, 760, 'films/snowflake.json');
          code(CODE, tl * 420, 118, 200, 21, 37.5);
          g.restore();
        });
      }],
      // 5 — Oyuncular: film tam ekrana büyür; sonra yakın plan.
      [S(5) - 0.12, (tl, t) => {
        const cut = S(6) - 0.1;
        if (t < cut) {
          const u = ease(tl / 0.45);
          show('snowflake', { x: 2.78 * (1 - u), y: 0.35 * (1 - u), h: 2.0 + (VH * 1.04 - 2.0) * u, ry: -0.2 * (1 - u), radius: 0.045 * (1 - u), time: 23.4 + tl, s: 1 + 0.01 * tl });
          hud.push(() => {
            pill('"walk"', 250, 330, { size: 46, fg: MINT, u: (t - at(5, 'walk')) / 0.22 });
            pill('"say"', 232, 440, { size: 46, fg: MINT, u: (t - at(5, 'talk')) / 0.22 });
            pill('"hug"', 232, 550, { size: 46, fg: MINT, u: (t - at(5, 'act')) / 0.22 });
          });
          fx.src = 'snowflake';
        } else {
          cutTo('snowflake', 8.5, cut, t); Object.assign(used[used.length - 1], { s: 1.24 + 0.012 * (t - cut), y: -0.34 });   /* klibin kendi altyazısı kadrajın altında kalır */
          hud.push(() => pill('lip-sync', 250, 330, { size: 46, fg: MINT, u: (t - at(6, 'lips')) / 0.22 }));
        }
      }],
      // 7 — Gerçek yerler: oda, orman, mutfak, sokak.
      [S(7) - 0.15, (tl, t) => {
        const P = [[S(7) - 0.15, 'come-in', 24.83, '"set": { "preset": "home" }'], [S(8) - 0.12, 'apple-thief', 21.4, '"preset": "forest", "time": "dawn"'],
          [S(9) - 0.12, 'midnight-snack', 14.3, '"room": "kitchen", "time": "night"'], [S(10) - 0.12, 'the-guest', 0.9, '"preset": "street", "weather": "rain"']];
        let k = 0; while (k + 1 < P.length && t >= P[k + 1][0]) k++;
        cutTo(P[k][1], P[k][2], P[k][0], t);
        hud.push(() => tag(P[k][3], (t - P[k][0]) / 0.22));
      }],
      // 11 — Eylemler: kapı, oturmak, bir şeyi almak.
      [S(11) - 0.15, (tl, t) => {
        const P = [[S(11) - 0.15, 'come-in', 6.63, '["door", "open"]'], [at(11, 'sit') - 0.08, 'the-guest', 22.1, '["sit", "sofa"]'], [at(11, 'and') - 0.08, 'midnight-snack', 16.37, '["pick", "cake"]']];
        let k = 0; while (k + 1 < P.length && t >= P[k + 1][0]) k++;
        cutTo(P[k][1], P[k][2], P[k][0], t);
        hud.push(() => tag(P[k][3], (t - P[k][0]) / 0.2));
      }],
      // 12 — Görünüm: tek satır, bütün film bir tablo.
      [S(12) - 0.15, (tl, t) => {
        const P = [[S(12) - 0.15, 'starry-night', 6.4, 'starry-night'], [at(12, 'the') - 0.05, 'great-wave', 4.2, 'great-wave'], [at(12, 'into') - 0.05, 'golden-tree', 8, 'gold-leaf']];
        let k = 0; while (k + 1 < P.length && t >= P[k + 1][0]) k++;
        cutTo(P[k][1], P[k][2], P[k][0], t);
        hud.push(() => tag(`"look": "${P[k][3]}"`, (t - P[k][0]) / 0.2));
      }],
      // 13 — Dünyalar: orman, dağ, okyanus, şehir, gezegen.
      [S(13) - 0.15, (tl, t) => {
        const P = [[S(13) - 0.15, 'deep-forest', 3, 'createForest()'], [S(14) - 0.1, 'first-light', 2.5, 'createLandscape()'], [S(15) - 0.1, 'open-water', 4, 'createOcean()'],
          [S(16) - 0.1, 'after-dark', 4.4, 'createCity()'], [S(17) - 0.1, 'orbital-dawn', 3, 'createPlanet()']];
        let k = 0; while (k + 1 < P.length && t >= P[k + 1][0]) k++;
        cutTo(P[k][1], P[k][2], P[k][0], t);
        const tc = at(16, 'five') - 0.1, tz = S(19) - 0.05;
        hud.push(() => {
          pill(P[k][3], 330, 150, { size: 46, fg: MINT, u: (t - P[k][0] - 0.1) / 0.22 });
          if (k === 3) counter(Math.round(5264 * out3((t - tc) / 1.0)), 'buildings', 110, 330, (t - tc) / 0.25);
          if (k === 4) counter(0, 'model files', 110, 330, (t - tz) / 0.25, 150);
        });
      }],
      // 20 — Satış: önce düz reklam, sonra ışık sahnesi.
      [S(20) - 0.15, (tl, t) => {
        const P = [[S(20) - 0.15, 'product-launch', 1.2], [S(21) - 0.1, 'asli', 1.6], [at(21, 'liquid') - 0.08, 'cold-pour', 1.0], [at(21, 'and') - 0.08, 'asli', 5.4]];
        let k = 0; while (k + 1 < P.length && t >= P[k + 1][0]) k++;
        cutTo(P[k][1], P[k][2], P[k][0], t);
        hud.push(() => {
          if (k) pill('"stage": true', 300, 150, { size: 46, fg: SUN, u: (t - S(21)) / 0.22 });
          pill('glass', 190, 880 - 620, { size: 46, font: SANS, weight: 900, u: (t - at(21, 'glass')) / 0.22 });
          pill('liquid', 204, 370, { size: 46, font: SANS, weight: 900, u: (t - at(21, 'liquid')) / 0.22 });
          pill('metal', 198, 480, { size: 46, font: SANS, weight: 900, u: (t - at(21, 'and') - 0.15) / 0.22 });
        });
      }],
      // 22 — Yazıdan ürün: solda betik, sağda ondan çıkan şişe.
      [S(22) - 0.15, (tl, t) => {
        const tb = S(23) - 0.1, u = (t - tb) / 0.35, v = out3(tl / 0.4);
        wall(t, tl + 2, 0.12);
        if (u > 0) show('flask', { x: 2.85, y: 0.3, h: 2.0, ry: -0.14, s: pop(u), radius: 0.05, time: 2.2 + (t - tb), opacity: clamp(u * 3) });
        hud.push(() => {
          g.save(); g.translate(-(1 - v) * 500, 0); g.globalAlpha = v;
          windowPanel(60, 190, 1010, 560, 'films/flask.json');
          code(SHAPE, tl * 150, 150, 300, 30, 52);
          g.restore();
          const [cx, cy] = px(2.85, 0.3 - 1.0);
          pill('built by Sculta · no 3D file', cx, cy + 62, { size: 36, font: SANS, weight: 900, u: (t - tb - 0.3) / 0.25 });
        });
      }],
      // 24 — Kendi siten: adresi ver, uygulamanı çeksin.
      [S(24) - 0.15, (tl, t) => {
        full('website-launch', 3.6 + tl * 1.6, tl); fx.src = 'website-launch';
        hud.push(() => tag('--template website-launch --from https://your.site', (t - S(24) - 0.1) / 0.22, 170));
      }],
      // 25 — Şablonlar: on dokuz hazır iş.
      [S(25) - 0.15, (tl, t) => {
        const items = [['product-launch', -3.35, 1.4, 0.16, 0.1], ['reel', -1.2, 2.7, 0.06, 2.3], ['asli', 0.95, 1.4, -0.06, 2.6], ['cold-pour', 3.45, 1.4, -0.16, 1]];
        for (const [i, [n, x, h, ry, off]] of items.entries()) { const u = (tl - i * 0.08) / 0.3; if (u > 0) show(n, { x, y: 0.75 + Math.sin(t * 1.3 + i * 2) * 0.03, h, ry, s: pop(u), radius: 0.05, time: off + tl, opacity: clamp(u * 3) }); }
        hud.push(() => {
          counter(19, 'templates', 640, 880 - 110, tl / 0.25, 130);
          pill('templates/', 960, 58, { size: 32, fg: SUN, u: (tl - 0.3) / 0.25 });
        });
      }],
      // 26 — Biçimler: aynı dosyadan üç oran.
      [S(26) - 0.15, (tl, t) => {
        const items = [['product-launch', -2.85, 1.9, 0.12, at(26, 'wide'), '16:9 wide'], ['product-launch-reel', 0.35, 3.0, 0, at(26, 'vertical'), '9:16 vertical'], ['product-launch-square', 3.1, 2.5, -0.12, at(26, 'and'), '1:1 square']];
        for (const [i, [n, x, h, ry]] of items.entries()) { const u = (tl - i * 0.09) / 0.3; if (u > 0) show(n, { x, y: 0.4, h, ry, s: pop(u), radius: 0.05, time: 0.3 + tl, opacity: clamp(u * 3) }); }
        hud.push(() => {
          const u = clamp(tl / 0.3);
          g.save(); g.globalAlpha = u * 0.8; g.strokeStyle = SUN; g.lineWidth = 3; g.setLineDash([10, 10]);
          for (const [, x, h] of items) { const [cx, cy] = px(x, 0.4 + h / 2); g.beginPath(); g.moveTo(960, 128); g.lineTo(cx, Math.max(140, cy - 14)); g.stroke(); }
          g.restore();
          pill('"formats": ["wide", "reel", "square"]', 960, 92, { size: 36, fg: SUN, u: tl / 0.25 });
          for (const [, x, h, , t0, label] of items) { const [cx, cy] = px(x, 0.4 - h / 2); pill(label, cx, cy + 62, { size: 42, font: SANS, weight: 900, u: (t - t0) / 0.25 }); }
        });
      }],
      // 27 — Bir tablo, çok video: her satır kendi videosu.
      [S(27) - 0.15, (tl, t) => {
        const t0 = S(27) + 0.35, on = (i) => t - t0 - i * 0.4;
        ROWS.forEach((n, i) => { const u = on(i) / 0.3; if (u > 0) show(`welcome-${n.toLowerCase()}`, { x: 0.75 + (i % 2) * 2.5, y: 1.2 - Math.floor(i / 2) * 1.95, h: 1.3, ry: -0.08, s: pop(u), radius: 0.05, time: 0.9 + Math.max(0, on(i)) * 0.9, opacity: clamp(u * 3) }); });
        hud.push(() => {
          const v = out3(tl / 0.4);
          g.save(); g.translate(-(1 - v) * 500, 0); g.globalAlpha = v;
          windowPanel(70, 210, 760, 520, 'people.csv');
          text('name,design', 130, 330, `700 38px ${MONO}`, 'rgba(244,242,238,0.5)');
          ROWS.forEach((n, i) => { const lit = on(i) > 0; if (lit) { rr(110, 366 + i * 70, 680, 60, 14); g.fillStyle = 'rgba(255,194,71,0.14)'; g.fill(); } text(`${n},${['harbour', 'saffron', 'orchid', 'cobalt'][i]}`, 130, 398 + i * 70, `700 38px ${MONO}`, lit ? SUN : INK); });
          g.restore();
          pill('render welcome --data people.csv', 450, 810, { size: 34, fg: MINT, u: (tl - 0.2) / 0.25 });
          ROWS.forEach((n, i) => { const [cx, cy] = px(0.75 + (i % 2) * 2.5, 1.2 - Math.floor(i / 2) * 1.95 - 0.65); pill(`out/welcome-${n.toLowerCase()}.mp4`, cx, cy + 24, { size: 24, u: (on(i) - 0.15) / 0.22 }); });
        });
      }],
      // 28 — Kendi işini denetler: lint çıktısı.
      [S(28) - 0.15, (tl, t) => {
        full('the-guest', 25.7 + tl * 0.3, tl, { bright: 0.45 });
        const rows = [[S(29) + 0.5, 'step 4 · 6.2 s  [face-hidden]', 'mia looks away from the camera'], [S(30), 'step 7 · 11.0 s  [foot-slide]', 'the feet slide 9% of body height'], [at(30, 'and'), 'step 9 · 14.5 s  [text-cut]', 'the title runs off the edge']];
        hud.push(() => scaled(960, 470, pop(tl / 0.3), () => {
          windowPanel(330, 170, 1260, 640, 'terminal');
          text('$', 390, 290, `700 36px ${MONO}`, HOT); text('npm run lint the-guest', 436, 290, `700 36px ${MONO}`, INK);
          rows.forEach(([t0, head, msg], i) => { const u = clamp((t - t0) / 0.2); if (u <= 0) return; g.save(); g.globalAlpha *= u; const y = 380 + i * 118;
            text('▲', 390, y, `700 30px ${MONO}`, SUN); text(head, 436, y, `700 30px ${MONO}`, INK); text(msg, 436, y + 40, `700 26px ${MONO}`, 'rgba(244,242,238,0.6)'); text('→ a fix for each', 1180, y + 40, `700 26px ${MONO}`, MINT); g.restore(); });
        }, clamp(tl * 5)));
      }],
      // 31 — Ajan: bir cümle yazılır, dosya ve video çıkar.
      [S(31) - 0.15, (tl, t) => {
        const tp = S(32), tw = S(33) - 0.05, tlk = at(33, 'looks') - 0.05, trn = at(33, 'and') - 0.05, tv = trn + 0.7;
        const u = (t - tv) / 0.35;
        wall(t, tl + 2, 0.12, 1, 'apple-thief');
        if (u > 0) show('apple-thief', { x: 2.72, y: 0.35, h: 2.2, ry: -0.14, s: pop(u), radius: 0.05, time: 7.2 + (t - tv), opacity: clamp(u * 3) });
        const mv = ease((t - tv + 0.15) / 0.4);
        hud.push(() => scaled(570 + 390 * (1 - mv), 490, pop(tl / 0.3) * (1.15 - 0.15 * mv), () => {
          g.translate(390 * (1 - mv), 0);
          windowPanel(90, 170, 960, 640, 'AI agent');
          const x = 140, lh = 58; let y = 290;
          const prompt = 'make me a cartoon', n = Math.floor(clamp((t - tp) / (E(32) - 0.3 - tp)) * prompt.length);
          text('>', x, y, `700 40px ${MONO}`, HOT); text(prompt.slice(0, n), x + 44, y, `700 40px ${MONO}`, INK);
          if (t < tw && Math.floor(t * 3) % 2 === 0) { g.fillStyle = INK; g.fillRect(x + 48 + g.measureText(prompt.slice(0, n)).width, y - 22, 20, 44); }
          if (t >= tw) {
            y += lh * 1.25; const done = t > tw + 0.7;
            if (done) check(x + 14, y, 20, MINT); else { g.beginPath(); g.arc(x + 14, y, 9, 0, 7); g.fillStyle = SUN; g.fill(); }
            text(done ? 'wrote films/apple-thief.json' : 'writing films/apple-thief.json', x + 44, y, `700 32px ${MONO}`, done ? MINT : INK);
            g.save(); g.globalAlpha *= 0.75;
            code(['  "cast": { "ela":  { "kind": "person", "age": "child" },', '            "rust": { "kind": "animal", "species": "fox" } },'], (t - tw) * 260, x + 44, y + 50, 21, 34, false);
            g.restore();
          }
          if (t >= tlk) { y += lh * 2.45; const done = t > tlk + 0.6; if (done) check(x + 14, y, 20, MINT); else { g.beginPath(); g.arc(x + 14, y, 9, 0, 7); g.fillStyle = SUN; g.fill(); } text('still · sheet · lint', x + 44, y, `700 32px ${MONO}`, done ? MINT : INK); }
          if (t >= trn) {
            y += lh * 1.1; const p = clamp((t - trn - 0.1) / 0.55);
            text('$', x, y, `700 32px ${MONO}`, HOT); text('npm run render apple-thief', x + 44, y, `700 32px ${MONO}`, INK);
            y += lh * 0.9; rr(x + 44, y - 9, 560, 18, 9); g.fillStyle = 'rgba(255,255,255,0.12)'; g.fill();
            rr(x + 44, y - 9, 560 * p, 18, 9); g.fillStyle = SUN; g.fill();
            text(`${Math.round(p * 739)} / 739 frames`, x + 630, y, `700 26px ${MONO}`, 'rgba(244,242,238,0.7)');
            if (p >= 1) { y += lh * 0.95; check(x + 14, y, 20, MINT); text('out/apple-thief.mp4', x + 44, y, `700 32px ${MONO}`, MINT); }
          }
        }, clamp(tl * 5)));
      }],
      // 34 — Bu film de öyle: canlı kare sayacı.
      [S(34) - 0.15, (tl, t) => {
        wall(t, tl + 2, 0.5);
        hud.push(() => scaled(960, 470, pop(tl / 0.3), () => {
          const f = Math.round(t * FPS);
          windowPanel(390, 250, 1140, 440, 'src/compositions/promo.js');
          text('$', 460, 366, `700 38px ${MONO}`, HOT); text('npm run render promo', 508, 366, `700 38px ${MONO}`, INK);
          text(`frame ${String(f).padStart(4, '0')}`, 460, 490, `700 116px ${MONO}`, SUN); text(`/ ${FRAMES}`, 1250, 506, `700 58px ${MONO}`, 'rgba(244,242,238,0.6)');
          rr(460, 596, 1000, 22, 11); g.fillStyle = 'rgba(255,255,255,0.12)'; g.fill();
          rr(460, 596, (1000 * f) / FRAMES, 22, 11); g.fillStyle = SUN; g.fill();
        }, clamp(tl * 5)));
      }],
      // 35 — Kapanış: logo, adres, yıldız.
      [S(35) - 0.15, (tl, t) => {
        wall(t, tl + 2, 0.24, 1.04);
        const tu = at(35, 'is') - 0.1, tb = S(36) - 0.3, k = t - STAR_T;
        hud.push(() => {
          veil(960, 480, 0.8);
          logo(960, 300, 250, tl / 0.3);
          pill('github.com/dogukanerguner/vithree', 960, 505, { size: 50, u: (t - tu) / 0.28, bg: INK, fg: '#0b0b10', line: null });
          // Yıldız düğmesi: imleç gelir, tıklar, düğme sarıya döner.
          const ub = (t - tb) / 0.28, on = k >= 0, bx = 960, by = 680, bw = on ? 380 : 300, press = on ? 1 + 0.12 * Math.exp(-k * 9) : 1;
          scaled(bx, by, pop(ub) * press, () => {
            rr(bx - bw / 2, by - 52, bw, 104, 22); g.fillStyle = on ? SUN : '#21262d'; g.fill();
            g.lineWidth = 3; g.strokeStyle = on ? SUN : 'rgba(240,246,252,0.25)'; g.stroke();
            star(bx - bw / 2 + 70, by - 2, 30, on ? '#0b0b10' : '#c9d1d9', on);
            text(on ? 'Starred' : 'Star', bx - bw / 2 + 122, by + 2, `900 54px ${SANS}`, on ? '#0b0b10' : '#f0f6fc');
          }, clamp(ub * 3));
          if (on && k < 1.2) for (let i = 0; i < 14; i++) {
            const a = (i / 14) * Math.PI * 2 + 0.3, d = 150 + 330 * out3(k / 0.9) * (0.7 + 0.3 * ((i * 37) % 10) / 10);
            g.save(); g.globalAlpha = clamp(1.2 - k * 1.1); star(bx + Math.cos(a) * d * 1.25, by + Math.sin(a) * d * 0.6, 12 + ((i * 53) % 12), i % 3 ? SUN : HOT); g.restore();
          }
          const uc = ease((t - tb - 0.1) / (STAR_T - tb - 0.15)), cx = 1420 - (1420 - (bx + 70)) * uc, cy = 1000 - (1000 - (by + 22)) * uc, ca = clamp((t - tb - 0.05) * 5) * clamp(1 - (k - 0.5) * 3);
          if (ca > 0) { g.save(); g.globalAlpha = ca; g.translate(cx, cy); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 56); g.lineTo(14, 43); g.lineTo(25, 66); g.lineTo(35, 61); g.lineTo(24, 39); g.lineTo(42, 39); g.closePath(); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 3.5; g.strokeStyle = '#0b0b10'; g.stroke(); g.restore(); }
          const ue = clamp((t - E(36) - 0.3) / 0.4);
          if (ue > 0) { g.save(); g.globalAlpha = ue; text('video from code, with three.js · open source', 960, 850, `900 50px ${SANS}`, INK, 'center'); g.restore(); }
        });
      }],
    ];

    const layout = (frame) => {
      const t = frame / FPS;
      used = []; hud = []; fx = { flash: 0, src: null, cut: 0, kind: 0 };
      let k = 0;
      while (k + 1 < scenes.length && t >= scenes[k + 1][0]) k++;
      const tl = t - scenes[k][0];
      scenes[k][1](tl, t);
      if (k) fx.flash = Math.max(fx.flash, 0.14 * Math.exp(-tl * 14));
      // Sahne kesimi: giden görüntü kesimden hemen önce bulanmaya başlar, gelen bulanık girip durulur.
      const before = k + 1 < scenes.length ? Math.exp(-(scenes[k + 1][0] - t) * 22) : 0, after = k ? Math.exp(-tl * 11) : 0;
      if (before > fx.cut || after > fx.cut) { fx.kind = (before > after ? k + 1 : k) % 3; fx.cut = Math.max(before, after); }
      // Her çekimin klibi: büyütülen çekim, karesi 4K parçada varsa oradan gelir; yoksa 1080p klipten (kurgu değişse de görüntü doğru kalır).
      for (const u of used) {
        const c = clips[u.name], n = c.frameAt(u.time), big = hi[u.name];
        u.frame = n; u.enlarged = enlarged(u); u.clip = big && u.enlarged && big.has(n) ? big : c;
        if (u.clip === big) u.time = (n + 0.5) / FPS;
      }
      return t;
    };
    // Büyütüldüğü hâlde 4K parçası olmayan kareler: hangi aralıkların eklenmesi gerektiği bir kez söylenir (scripts/promo-clips.sh içindeki `big` satırları).
    if (parted) {
      const miss = {};
      for (let f = 0; f < FRAMES; f++) { layout(f); for (const u of used) if (u.enlarged && u.clip === clips[u.name]) (miss[u.name] ??= new Set()).add(u.frame); }
      const lines = Object.entries(miss).map(([n, set]) => {
        const fr = [...set].sort((a, b) => a - b), runs = [];
        for (const x of fr) { const r = runs[runs.length - 1]; if (r && x <= r[1] + 1) r[1] = x; else runs.push([x, x]); }
        return `big ${n} ${runs.map(([a, b]) => `${a}-${b}`).join(' ')}`;
      });
      if (lines.length) console.warn(`promo: these shots fill the frame but have no 4K part, so they come from the 1080p clip. Lines for scripts/promo-clips.sh (frames of the clip):\n${lines.join('\n')}`);
    }

    return {
      async prepare(ctx) {
        layout(ctx.frame);
        await Promise.all(used.map((u) => u.clip.seek(u.time)));
      },
      render(ctx) {
        const f = ctx.frame, t = layout(f);
        bg.material.uniforms.uTime.value = t;
        const beat = Math.exp(-((((t - BEAT0) % BEAT2) + BEAT2) % BEAT2) * 7);      // her iki vuruşta küçük bir nabız
        pool.forEach((m, i) => {
          const u = used[i];
          m.visible = !!u;
          if (!u) return;
          const c = u.clip, un = m.material.uniforms, s = u.s * (1 + 0.006 * beat);
          m.position.set(u.x, u.y, u.z); m.rotation.set(u.rx, u.ry, u.rz); m.scale.set(u.h * c.aspect * s, u.h * s, 1);
          m.renderOrder = i;
          un.map.value = c.texture; un.uAspect.value = c.aspect; un.uOpacity.value = u.opacity; un.uWipe.value = u.wipe; un.uBright.value = u.bright; un.uRadius.value = u.radius;
        });

        g.setTransform(width / 1920, 0, 0, height / 1080, 0, 0);
        g.clearRect(0, 0, 1920, 1080);
        for (const fn of hud) fn();
        // Sürekli ögeler: kare etiketi, kaynak dosya, altyazı, ilerleme çizgisi.
        g.font = `700 26px ${MONO}`;
        const tag = `frame ${String(f).padStart(4, '0')}`, tw = g.measureText(tag).width + 76;
        rr(44, 40, tw, 50, 25); g.fillStyle = PANEL; g.fill();
        g.beginPath(); g.arc(72, 65, 7, 0, 7); g.fillStyle = HOT; g.fill();
        text(tag, 92, 66, `700 26px ${MONO}`, INK);
        if (fx.src) { const s = sourceOf(fx.src); g.font = `700 26px ${MONO}`; const w = g.measureText(s).width + 52; rr(1876 - w, 40, w, 50, 25); g.fillStyle = PANEL; g.fill(); text(s, 1876 - w / 2, 66, `700 26px ${MONO}`, SUN, 'center'); }
        caption(t);
        g.fillStyle = 'rgba(255,255,255,0.14)'; g.fillRect(0, 1072, 1920, 8);
        g.fillStyle = HOT; g.fillRect(0, 1072, (1920 * f) / (FRAMES - 1), 8);
        hudTex.needsUpdate = true;

        post.material.uniforms.uFlash.value = fx.flash; post.material.uniforms.uCut.value = Math.min(1, fx.cut); post.material.uniforms.uKind.value = fx.kind; post.material.uniforms.uTime.value = t;
        post.material.uniforms.uFade.value = Math.min(1, (f + 1) / 4) * clamp((FRAMES - 1 - f) / 14);
        renderer.setRenderTarget(rt); renderer.render(scene, camera);
        renderer.setRenderTarget(null); renderer.render(postScene, postCam);
      },
    };
  },
});

// Sahne kesimleri (ses efektleri için) ve yıldıza tıklama anı.
const CUTS = [1, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 20, 21, 22, 24, 25, 26, 27, 28, 31, 34, 35].map((i) => S(i) - 0.15);
const STAR_T = at(36, 'star') + 0.1;
