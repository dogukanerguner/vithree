// PROMO-TR — vithree'yi anlatan Türkçe tanıtım filmi. Bu film de bir vithree kompozisyonu:
// repodaki filmlerin render'ları sahnenin içinde ekranlarda oynar (loadClip), yazılar bir 2B tuvalde çizilir.
// Kurgu, anlatım kaydındaki söz parçalarının zamanlarına göre kesilir (films/voices/promo-tr/timing.json).
// Hazırlık: filmleri render edin, sonra `sh scripts/promo-clips.sh` ve `node scripts/promo-voice.mjs`.
// Anlatım ElevenLabs, müzik Suno ile üretildi; görüntünün her karesi bu dosyadan çıkar.
import * as THREE from 'three';
import interBlack from '@fontsource/inter/files/inter-latin-900-normal.woff?url';
import interBlackExt from '@fontsource/inter/files/inter-latin-ext-900-normal.woff?url';
import interBold from '@fontsource/inter/files/inter-latin-700-normal.woff?url';
import interBoldExt from '@fontsource/inter/files/inter-latin-ext-700-normal.woff?url';
import monoBold from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff?url';
import monoBoldExt from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-ext-700-normal.woff?url';
import { defineComposition, loadFont, loadClip, loadAudio, clamp, smoothstep } from 'vithree';
import { createBand } from 'vithree/kit';
import timing from '../../films/voices/promo-tr/timing.json';
import voiceUrl from '../../films/voices/promo-tr/narration-tight.mp3?url';
import musicUrl from '../../films/music/frame-zero.mp3?url';

const FPS = 30, SECONDS = 59.3, FRAMES = Math.round(FPS * SECONDS);
// Müzik: 167.75 BPM, ilk vuruş dosyada 0.345 sn'de. Parça 28 sn olduğu için ölçü sınırlarından üç parça hâlinde çalınır.
const BAR = 240 / 167.75, M_SKIP = 0.2, BEAT0 = 0.345 - M_SKIP, BEAT2 = BAR / 2;
const SEG = timing.segments, S = (i) => SEG[i].t0, E = (i) => SEG[i].t1;

const INK = '#f4f2ee', HOT = '#ff5d3b', SUN = '#ffc247', MINT = '#5ee6c4', PANEL = 'rgba(13,13,20,0.93)';
const SANS = 'Inter, InterExt, sans-serif', MONO = 'Mono, MonoExt, monospace';
const VH = 2 * 10 * Math.tan(THREE.MathUtils.degToRad(15)), PX = 1080 / VH;   // z=0 düzleminde görünen yükseklik ve birim başına piksel

const CLIPS = ['catch', 'catch-starry', 'new-friend', 'the-gift', 'moonlight', 'little-bot', 'showreel', 'starry-night', 'great-wave', 'golden-tree',
  'first-light', 'fox-run', 'after-dark', 'littlest-tokyo', 'robot-and-fox', 'first-hello', 'product-launch', 'product-launch-reel', 'product-launch-square', 'reel', 'sale'];
const WALL = ['after-dark', 'catch', 'first-light', 'starry-night', 'robot-and-fox', 'great-wave', 'fox-run', 'new-friend', 'littlest-tokyo', 'golden-tree',
  'moonlight', 'product-launch', 'the-gift', 'showreel', 'little-bot'];
const SOURCE = { 'after-dark': 'src/compositions/after-dark.js', 'fox-run': 'src/compositions/fox-run.js', 'first-light': 'src/compositions/first-light.js',
  'littlest-tokyo': 'src/compositions/littlest-tokyo.js', 'catch-starry': 'films/catch.json' };
const sourceOf = (n) => SOURCE[n] ?? `films/${n}.json`;

// Altyazı: her söz parçası birkaç sözcüklük öbeklere bölünür; sözcük zamanları parçanın süresine harf sayısıyla dağıtılır.
const CAPTIONS = [
  ['Bu videodaki', 'her kareyi', 'kod çizdi.', 'Kamera kullanmadık,', 'montaj programı da', 'açmadık.'],
  ['Aracın adı', 'vithree.', 'Açık kaynak', 've ücretsiz.'],
  ['Çizgi film', 'mi lazım?'],
  ['Yirmi satırlık', 'bir JSON dosyası', 'yazıyorsun.'],
  ['Karakterler', 'yürüyor, konuşuyor.', 'Dudakları da', 'sese göre', 'oynuyor.'],
  ['Aynı sahneyi', 'Van Gogh tablosuna', 'çevirmek', 'tek satır.'],
  ['Daha gerçekçi', 'bir şey istersen'],
  ['dağı, gölü,', 'yetmiş bin ağacı', 'kod üretiyor.'],
  ['Hazır model de', 'koyabilirsin,', 'bu tilki', 'öyle koşuyor.'],
  ['Şu şehirde', 'beş binden fazla', 'bina var'],
  ['ve hiçbiri', 'bir dosyadan', 'gelmiyor.'],
  ['Ürün reklamı,'],
  ['Reels,'],
  ['indirim videosu için', 'hazır şablonlar', 'da var.'],
  ['Aynı dosyadan', 'yatay, dikey', 've kare çıkıyor.'],
  ['En sevdiğim', 'kısmı şu.'],
  ['Yapay zekâ', 'ajanına,'],
  ['“Bana bir çizgi film yap”', 'diyorsun.'],
  ['Dosyayı', 'o yazıyor,'],
  ['videoyu da', 'o çıkarıyor.'],
  ['Bu arada,'],
  ['şu an izlediğin', 'video da', 'vithree ile yapıldı.'],
  ['Kodun tamamı', "GitHub'da,", 'link aşağıda.'],
  ['Beğendiysen', 'bir yıldız bırak.'],
];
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
const tr = new Intl.NumberFormat('tr-TR');

const CODE = [
  '{',
  '  "set": "studio",',
  '  "cast": {',
  '    "mango": { "kind": "critter", "ears": "cat" },',
  '    "plum":  { "kind": "blob", "ears": "bear" },',
  '    "ball":  { "kind": "ball", "heldBy": "mango" }',
  '  },',
  '  "script": [',
  '    { "mango": ["say", "Ready?"] },',
  '    { "plum": "nod" },',
  '    { "mango": ["throw", { "prop": "ball", "to": "plum" }] },',
  '    { "plum": ["say", "Got it!"], "mango": "cheer" },',
  '    { "plum": ["say", "I need a nap."] },',
  '    { "plum": "sleep", "mango": ["point", "plum"] },',
  '    { "mango": ["hug", "plum"] }',
  '  ]',
  '}',
];

export default defineComposition({
  id: 'promo-tr', width: 1920, height: 1080, fps: FPS, durationInFrames: FRAMES,

  async audio(ctx) {
    const band = createBand(ctx, { reverb: 0.15 });
    const music = await loadAudio(ctx, musicUrl), voice = await loadAudio(ctx, voiceUrl);
    // Üç müzik parçası: [başlangıç anı, dosyadaki yer, süre]. Ekler ölçü başına denk gelir, 10 ms'lik geçişle.
    const a = BEAT0 + 10 * BAR, b = a + 12 * BAR;
    for (const [t, off, dur] of [[0, M_SKIP, a + 0.01], [a - 0.01, 0.335, 12 * BAR + 0.02], [b - 0.01, 0.335, 60]]) {
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = music;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9, t + 0.01);
      if (dur < 60) { g.gain.setValueAtTime(0.9, t + dur - 0.01); g.gain.linearRampToValueAtTime(0, t + dur); }
      src.connect(g).connect(band.buses.musicLevel);
      src.start(t, off, dur);
    }
    band.duckMusic([[0.25, E(23) + 0.1]], 0.3);
    const vs = ctx.createBufferSource(), vg = ctx.createGain();
    vs.buffer = voice; vg.gain.value = 1.5;
    vs.connect(vg).connect(band.buses.master);
    vs.start(0);
    const { sfx } = band;
    for (const t of CUTS) sfx.whoosh(t - 0.2, t + 0.06, 0.13, 500, 6000);
    sfx.impact(at(1, 'vithree'), 0.45);
    for (const t of [at(1, 'Açık'), at(1, 'ücretsiz'), at(7, 'dağı'), at(7, 'gölü'), S(11), S(12), S(13), at(14, 'yatay'), at(14, 'dikey'), at(14, 've'), at(22, 'GitHub')]) sfx.pop(t, 700, 0.6);
    sfx.sparkle(STAR_T, 8, 0.6); sfx.impact(STAR_T, 0.35);
  },

  async setup({ renderer, width, height }) {
    await Promise.all([
      loadFont('Inter', interBlack, { weight: '900' }), loadFont('InterExt', interBlackExt, { weight: '900' }),
      loadFont('Inter', interBold, { weight: '700' }), loadFont('InterExt', interBoldExt, { weight: '700' }),
      loadFont('Mono', monoBold, { weight: '700' }), loadFont('MonoExt', monoBoldExt, { weight: '700' }),
    ]);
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
          c += vec3(0.20, 0.03, 0.02) * exp(-2.2 * dot(p - a, p - a)) + vec3(0.02, 0.07, 0.16) * exp(-1.8 * dot(p + b, p + b));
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

    // Son geçiş: sahne (doğrusal) sRGB'ye çevrilir, üstüne 2B tuval bindirilir.
    const rt = new THREE.WebGLRenderTarget(width, height, { samples: 4, type: THREE.HalfFloatType });
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const g = canvas.getContext('2d');
    const hudTex = new THREE.CanvasTexture(canvas);
    hudTex.colorSpace = THREE.NoColorSpace; hudTex.minFilter = hudTex.magFilter = THREE.LinearFilter; hudTex.generateMipmaps = false;
    const post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { tScene: { value: rt.texture }, tHud: { value: hudTex }, uFlash: { value: 0 }, uFade: { value: 1 }, uVig: { value: 0.5 } },
      depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D tScene, tHud; uniform float uFlash, uFade, uVig; varying vec2 vUv;
        vec3 oetf(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
        void main(){
          vec3 c = oetf(clamp(texture2D(tScene, vUv).rgb, 0.0, 1.0));
          vec2 d = vUv - 0.5; c *= 1.0 - uVig * dot(d, d) * 1.5;
          vec4 h = texture2D(tHud, vUv);
          c = mix(c, h.rgb, h.a) + uFlash;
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
      text(tr.format(value), x, y, `900 ${size}px ${SANS}`, INK);
      const w = g.measureText(tr.format(value)).width;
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
    const wall = (t, tl, bright, spread = 1) => {
      WALL.forEach((n, i) => {
        const col = i % 5, row = Math.floor(i / 5), u = out3((tl - 0.02 * ((i * 7) % 15)) / 0.55);
        show(n, { x: (col - 2) * 3.6 * spread + Math.sin(t * 0.25) * 0.5, y: (1 - row) * 2.08 * spread, z: -4 - (1 - u) * 14, h: 1.86, ry: -0.1 + Math.sin(t * 0.2) * 0.05,
          radius: 0.05, time: t * 1 + i * 1.7, opacity: u, bright: bright * (0.75 + 0.25 * u) });
      });
    };

    const HOOK = [['after-dark', 6.2], ['fox-run', 6.2], ['starry-night', 6.4], ['first-light', 5], ['catch', 9.9], ['littlest-tokyo', 4], ['great-wave', 4.2], ['robot-and-fox', 8.2]];
    const scenes = [
      // 0 — Kanca: vuruşla kesilen tam ekran görüntüler.
      [0, (tl, t) => {
        const k = clamp(Math.floor((t - BEAT0) / BEAT2), 0, HOOK.length - 1), cut = k ? BEAT0 + k * BEAT2 : 0, [n, off] = HOOK[k];
        full(n, off + (t - cut), t - cut, { rz: (k % 2 ? 1 : -1) * 0.008 });
        if (k) fx.flash = Math.max(fx.flash, 0.3 * Math.exp(-(t - cut) * 16));
        fx.src = n;
      }],
      // 1 — Ad: ekran duvarı ve logo.
      [S(1) - 0.2, (tl, t) => {
        wall(t, tl, 0.3);
        const tv = at(1, 'vithree') - 0.05, ta = at(1, 'Açık'), tu = at(1, 'ücretsiz');
        hud.push(() => {
          veil(960, 470, 0.72 * clamp((t - tv + 0.2) / 0.3));
          logo(960, 420, 320, (t - tv) / 0.3);
          pill('açık kaynak', 690, 668, { size: 54, font: SANS, weight: 900, u: (t - ta) / 0.25, bg: MINT, fg: '#0b0b10', line: null });
          pill('MIT', 1010, 668, { size: 54, font: SANS, weight: 900, u: (t - ta - 0.15) / 0.25, bg: INK, fg: '#0b0b10', line: null });
          pill('ücretsiz', 1262, 668, { size: 54, font: SANS, weight: 900, u: (t - tu) / 0.25, bg: SUN, fg: '#0b0b10', line: null });
        });
      }],
      // 2 — Soru.
      [S(2) - 0.15, (tl) => { full('new-friend', 6 + tl, tl); fx.src = 'new-friend'; }],
      // 3 — JSON: solda yazılan dosya, sağda ondan çıkan film.
      [S(3) - 0.12, (tl) => {
        const u = out3(tl / 0.4);
        show('catch', { x: 2.78 + (1 - u) * 3, y: 0.35, h: 2.0, ry: -0.2, radius: 0.045, time: 3.2 + tl, opacity: u });
        hud.push(() => {
          g.save(); g.translate(-(1 - u) * 500, 0); g.globalAlpha = u;
          windowPanel(40, 96, 1010, 760, 'films/catch.json');
          code(CODE, tl * 300, 128, 200, 26, 37.5);
          g.restore();
        });
      }],
      // 4 — Oyuncular: film tam ekrana büyür; sonra yakın plan.
      [S(4) - 0.12, (tl, t) => {
        const cut = at(4, 'Dudakları') - 0.1;
        if (t < cut) {
          const u = ease(tl / 0.45);
          show('catch', { x: 2.78 * (1 - u), y: 0.35 * (1 - u), h: 2.0 + (VH * 1.04 - 2.0) * u, ry: -0.2 * (1 - u), radius: 0.045 * (1 - u), time: 16.4 + tl, s: 1 + 0.01 * tl });
          hud.push(() => {
            pill('"walk"', 250, 330, { size: 46, fg: MINT, u: (t - at(4, 'yürüyor')) / 0.22 });
            pill('"say"', 232, 440, { size: 46, fg: MINT, u: (t - at(4, 'konuşuyor')) / 0.22 });
          });
          fx.src = 'catch';
        } else {
          full('new-friend', 0.2 + (t - cut), t - cut);
          fx.flash = 0.3 * Math.exp(-(t - cut) * 16); fx.src = 'new-friend';
          hud.push(() => pill('lip-sync', 250, 330, { size: 46, fg: MINT, u: (t - at(4, 'sese')) / 0.22 }));
        }
      }],
      // 5 — Görünüm: aynı senaryo, tek satırla Van Gogh.
      [S(5) - 0.15, (tl, t) => {
        const tw = at(5, 'Van') - 0.2, c0 = at(5, 'çevirmek') - 0.05, c1 = at(5, 'tek') - 0.08, c2 = c1 + 0.5;
        let look = 'starry-night';
        const cut = (n, off, c) => { full(n, off + (t - c), t - c); fx.flash = 0.3 * Math.exp(-(t - c) * 16); };
        if (t < c0) {
          // Aynı film, aynı kare: sağda özgün hâli, soldan "look" satırı eklenmiş hâli açılır.
          const w = ease((t - tw) / 0.6), z = { s: 1.12 + 0.03 * tl, x: 0.35 };
          show('catch', { time: 6.1 + tl, ...z });
          if (w > 0) show('catch-starry', { time: 6.1 + tl, wipe: 0.5 + (w - 0.5) / z.s - z.x / (VH * 16 / 9 * z.s), ...z });
          if (w > 0 && w < 1) hud.push(() => { g.save(); g.shadowColor = SUN; g.shadowBlur = 40; g.fillStyle = '#fff'; g.fillRect(w * 1920 - 4, 0, 8, 1080); g.restore(); });
        } else if (t < c1) cut('starry-night', 6.4, c0);
        else if (t < c2) { cut('great-wave', 4.2, c1); look = 'great-wave'; }
        else { cut('golden-tree', 8, c2); look = 'gold-leaf'; }
        hud.push(() => {
          const line = `"look": "${look}"`, n = t < c0 ? Math.floor(clamp((tl - 0.1) / 0.6) * line.length) : line.length;
          g.font = `700 54px ${MONO}`;
          const w = g.measureText(line).width + 90;
          scaled(960, 150, pop(tl / 0.2), () => { rr(960 - w / 2, 98, w, 104, 26); g.fillStyle = PANEL; g.fill(); g.lineWidth = 3; g.strokeStyle = SUN; g.stroke(); code([line], n, 960 - w / 2 + 45, 152, 54, 0, false); });
        });
      }],
      // 6 — Manzara: dağ, göl, 70.000 ağaç.
      [S(6) - 0.15, (tl, t) => {
        full('first-light', 1.5 + tl * 0.95, tl); fx.src = 'first-light';
        const tc = at(7, 'yetmiş') - 0.1;
        hud.push(() => {
          pill('dağ', 190, 300, { size: 46, font: SANS, weight: 900, u: (t - at(7, 'dağı')) / 0.22 });
          pill('göl', 345, 300, { size: 46, font: SANS, weight: 900, u: (t - at(7, 'gölü')) / 0.22 });
          counter(Math.round(70000 * out3((t - tc) / 1.1)), 'ağaç', 110, 470, (t - tc) / 0.25);
        });
      }],
      // 8 — Hazır model: tilki.
      [S(8) - 0.15, (tl, t) => {
        full('fox-run', 5.3 + tl, tl); fx.src = 'fox-run';
        hud.push(() => { pill('Fox.glb', 235, 300, { size: 50, fg: SUN, u: (t - at(8, 'model')) / 0.22 }); pill('glTF · iskelet animasyonu', 372, 410, { size: 34, font: SANS, u: (t - at(8, 'model') - 0.25) / 0.22 }); });
      }],
      // 9 — Şehir: 5.264 bina, model dosyası yok.
      [S(9) - 0.15, (tl, t) => {
        full('after-dark', 4.4 + tl, tl); fx.src = 'after-dark';
        const tc = at(9, 'beş') - 0.1, tz = at(10, 'bir');
        hud.push(() => {
          counter(Math.round(5264 * out3((t - tc) / 1.1)), 'bina', 110, 330, (t - tc) / 0.25);
          counter(0, 'model dosyası', 110, 520, (t - tz) / 0.25, 130);
        });
      }],
      // 11 — Şablonlar: üç ayrı iş, söylendikçe gelir.
      [S(11) - 0.15, (tl, t) => {
        const items = [['product-launch', -3.0, 1.72, 0.16, S(11), 'ürün reklamı', 0.1], ['reel', 0.05, 3.0, 0, S(12), 'reels', 2.3], ['sale', 3.0, 2.5, -0.16, S(13), 'indirim', 0.1]];
        for (const [i, [n, x, h, ry, t0, , off]] of items.entries()) { const u = (t - t0 + 0.08) / 0.3; if (u > 0) show(n, { x, y: 0.6 + Math.sin(t * 1.3 + i * 2) * 0.03, h, ry, s: pop(u), radius: 0.05, time: off + Math.max(0, t - t0), opacity: clamp(u * 3) }); }
        hud.push(() => {
          for (const [, x, h, , t0, label] of items) { const [cx, cy] = px(x, 0.6 - h / 2); pill(label, cx, cy + 62, { size: 42, font: SANS, weight: 900, u: (t - t0 - 0.12) / 0.25 }); }
          pill('templates/', 960, 58, { size: 32, fg: SUN, u: (t - at(13, 'hazır')) / 0.25 });
        });
      }],
      // 14 — Biçimler: aynı dosyadan üç oran.
      [S(14) - 0.15, (tl, t) => {
        const items = [['product-launch', -2.85, 1.9, 0.12, at(14, 'yatay'), '16:9 yatay'], ['product-launch-reel', 0.35, 3.0, 0, at(14, 'dikey'), '9:16 dikey'], ['product-launch-square', 3.1, 2.5, -0.12, at(14, 've'), '1:1 kare']];
        for (const [i, [n, x, h, ry]] of items.entries()) { const u = (tl - i * 0.09) / 0.3; if (u > 0) show(n, { x, y: 0.4, h, ry, s: pop(u), radius: 0.05, time: 0.3 + tl, opacity: clamp(u * 3) }); }
        hud.push(() => {
          const u = clamp(tl / 0.3);
          g.save(); g.globalAlpha = u * 0.8; g.strokeStyle = SUN; g.lineWidth = 3; g.setLineDash([10, 10]);
          for (const [, x, h] of items) { const [cx, cy] = px(x, 0.4 + h / 2); g.beginPath(); g.moveTo(960, 128); g.lineTo(cx, Math.max(140, cy - 14)); g.stroke(); }
          g.restore();
          pill('films/product-launch.json', 960, 92, { size: 36, fg: SUN, u: tl / 0.25 });
          for (const [, x, h, , t0, label] of items) { const [cx, cy] = px(x, 0.4 - h / 2); pill(label, cx, cy + 62, { size: 42, font: SANS, weight: 900, u: (t - t0) / 0.25 }); }
        });
      }],
      // 15 — Ajan: bir cümle yazılır, dosya ve video çıkar.
      [S(15) - 0.15, (tl, t) => {
        const tp = S(16), tw = S(18) - 0.05, trn = S(19) - 0.05, tv = trn + 0.75;
        const u = (t - tv) / 0.35;
        if (u > 0) show('robot-and-fox', { x: 2.72, y: 0.35, h: 2.2, ry: -0.14, s: pop(u), radius: 0.05, time: 6.5 + (t - tv), opacity: clamp(u * 3) });
        const mv = ease((t - tv + 0.15) / 0.4);
        hud.push(() => scaled(570 + 390 * (1 - mv), 490, pop(tl / 0.3) * (1.15 - 0.15 * mv), () => {
          g.translate(390 * (1 - mv), 0);
          windowPanel(90, 170, 960, 640, 'yapay zekâ ajanı');
          const x = 140, lh = 58; let y = 290;
          const prompt = 'bana bir çizgi film yap', n = Math.floor(clamp((t - tp) / (E(17) - 0.45 - tp)) * prompt.length);
          text('>', x, y, `700 40px ${MONO}`, HOT); text(prompt.slice(0, n), x + 44, y, `700 40px ${MONO}`, INK);
          if (t < tw && Math.floor(t * 3) % 2 === 0) { g.fillStyle = INK; g.fillRect(x + 48 + g.measureText(prompt.slice(0, n)).width, y - 22, 20, 44); }
          if (t >= tw) {
            y += lh * 1.25; const done = t > tw + 0.75;
            if (done) check(x + 14, y, 20, MINT); else { g.beginPath(); g.arc(x + 14, y, 9, 0, 7); g.fillStyle = SUN; g.fill(); }
            text(done ? 'films/robot-and-fox.json yazıldı' : 'films/robot-and-fox.json yazılıyor', x + 44, y, `700 32px ${MONO}`, done ? MINT : INK);
            g.save(); g.globalAlpha *= 0.75;
            code(['  "cast": { "rex": { "kind": "model", "model": "robot" },', '            "fox": { "kind": "model", "model": "fox" } },', '  "script": [ { "rex": "wave", "mia": ["look", "rex"] }, …'], (t - tw) * 260, x + 44, y + 50, 21, 34, false);
            g.restore();
          }
          if (t >= trn) {
            y += lh * 3.05; const p = clamp((t - trn - 0.1) / 0.6);
            text('$', x, y, `700 32px ${MONO}`, HOT); text('npm run render robot-and-fox', x + 44, y, `700 32px ${MONO}`, INK);
            y += lh; rr(x + 44, y - 9, 560, 18, 9); g.fillStyle = 'rgba(255,255,255,0.12)'; g.fill();
            rr(x + 44, y - 9, 560 * p, 18, 9); g.fillStyle = SUN; g.fill();
            text(`${Math.round(p * 420)} / 420 kare`, x + 630, y, `700 26px ${MONO}`, 'rgba(244,242,238,0.7)');
            if (p >= 1) { y += lh; check(x + 14, y, 20, MINT); text('out/robot-and-fox.mp4', x + 44, y, `700 32px ${MONO}`, MINT); }
          }
        }, clamp(tl * 5)));
      }],
      // 20 — Bu film de öyle: canlı kare sayacı.
      [S(20) - 0.15, (tl, t) => {
        wall(t, tl + 2, 0.5);
        hud.push(() => scaled(960, 470, pop(tl / 0.3), () => {
          const f = Math.round(t * FPS);
          windowPanel(390, 250, 1140, 440, 'src/compositions/promo-tr.js');
          text('$', 460, 366, `700 38px ${MONO}`, HOT); text('npm run render promo-tr', 508, 366, `700 38px ${MONO}`, INK);
          text(`kare ${String(f).padStart(4, '0')}`, 460, 490, `700 124px ${MONO}`, SUN); text(`/ ${FRAMES}`, 1170, 506, `700 64px ${MONO}`, 'rgba(244,242,238,0.6)');
          rr(460, 596, 1000, 22, 11); g.fillStyle = 'rgba(255,255,255,0.12)'; g.fill();
          rr(460, 596, (1000 * f) / FRAMES, 22, 11); g.fillStyle = SUN; g.fill();
        }, clamp(tl * 5)));
      }],
      // 22 — Kapanış: logo, adres, yıldız.
      [S(22) - 0.15, (tl, t) => {
        wall(t, tl + 2, 0.24, 1.04);
        const tu = at(22, 'GitHub') - 0.1, tb = S(23) - 0.15, k = t - STAR_T;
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
          const uc = ease((t - tb - 0.2) / 0.75), cx = 1420 - (1420 - (bx + 70)) * uc, cy = 1000 - (1000 - (by + 22)) * uc, ca = clamp((t - tb - 0.15) * 5) * clamp(1 - (k - 0.5) * 3);
          if (ca > 0) { g.save(); g.globalAlpha = ca; g.translate(cx, cy); g.scale(on ? 1 : 1.0, 1); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 56); g.lineTo(14, 43); g.lineTo(25, 66); g.lineTo(35, 61); g.lineTo(24, 39); g.lineTo(42, 39); g.closePath(); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 3.5; g.strokeStyle = '#0b0b10'; g.stroke(); g.restore(); }
          const ue = clamp((t - E(23) - 0.3) / 0.4);
          if (ue > 0) { g.save(); g.globalAlpha = ue; text('three.js ile kodla video · açık kaynak', 960, 850, `900 50px ${SANS}`, INK, 'center'); g.restore(); }
        });
      }],
    ];

    const layout = (frame) => {
      const t = frame / FPS;
      used = []; hud = []; fx = { flash: 0, src: null };
      let k = 0;
      while (k + 1 < scenes.length && t >= scenes[k + 1][0]) k++;
      const tl = t - scenes[k][0];
      scenes[k][1](tl, t);
      if (k) fx.flash = Math.max(fx.flash, 0.14 * Math.exp(-tl * 14));
      return t;
    };

    return {
      async prepare(ctx) {
        layout(ctx.frame);
        await Promise.all(used.map((u) => clips[u.name].seek(u.time)));
      },
      render(ctx) {
        const f = ctx.frame, t = layout(f);
        bg.material.uniforms.uTime.value = t;
        const beat = Math.exp(-((((t - BEAT0) % BEAT2) + BEAT2) % BEAT2) * 7);      // her iki vuruşta küçük bir nabız
        pool.forEach((m, i) => {
          const u = used[i];
          m.visible = !!u;
          if (!u) return;
          const c = clips[u.name], un = m.material.uniforms, s = u.s * (1 + 0.006 * beat);
          m.position.set(u.x, u.y, u.z); m.rotation.set(u.rx, u.ry, u.rz); m.scale.set(u.h * c.aspect * s, u.h * s, 1);
          m.renderOrder = i;
          un.map.value = c.texture; un.uAspect.value = c.aspect; un.uOpacity.value = u.opacity; un.uWipe.value = u.wipe; un.uBright.value = u.bright; un.uRadius.value = u.radius;
        });

        g.setTransform(width / 1920, 0, 0, height / 1080, 0, 0);
        g.clearRect(0, 0, 1920, 1080);
        for (const fn of hud) fn();
        // Sürekli ögeler: kare etiketi, kaynak dosya, altyazı, ilerleme çizgisi.
        g.font = `700 26px ${MONO}`;
        const tag = `kare ${String(f).padStart(4, '0')}`, tw = g.measureText(tag).width + 76;
        rr(44, 40, tw, 50, 25); g.fillStyle = PANEL; g.fill();
        g.beginPath(); g.arc(72, 65, 7, 0, 7); g.fillStyle = HOT; g.fill();
        text(tag, 92, 66, `700 26px ${MONO}`, INK);
        if (fx.src) { const s = sourceOf(fx.src); g.font = `700 26px ${MONO}`; const w = g.measureText(s).width + 52; rr(1876 - w, 40, w, 50, 25); g.fillStyle = PANEL; g.fill(); text(s, 1876 - w / 2, 66, `700 26px ${MONO}`, SUN, 'center'); }
        caption(t);
        g.fillStyle = 'rgba(255,255,255,0.14)'; g.fillRect(0, 1072, 1920, 8);
        g.fillStyle = HOT; g.fillRect(0, 1072, (1920 * f) / (FRAMES - 1), 8);
        hudTex.needsUpdate = true;

        post.material.uniforms.uFlash.value = fx.flash;
        post.material.uniforms.uFade.value = Math.min(1, (f + 1) / 4) * clamp((FRAMES - 1 - f) / 14);
        renderer.setRenderTarget(rt); renderer.render(scene, camera);
        renderer.setRenderTarget(null); renderer.render(postScene, postCam);
      },
    };
  },
});

// Sahne kesimleri (ses efektleri için) ve yıldıza tıklama anı.
const CUTS = [1, 2, 3, 4, 5, 6, 8, 9, 11, 14, 15, 20, 22].map((i) => S(i) - 0.15);
const STAR_T = (() => { for (const c of CHUNKS) for (const x of c.words) if (x.w === 'yıldız') return x.t + 0.12; return S(23) + 0.9; })();
