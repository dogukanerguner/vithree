import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { pixelScale } from './text.js';

const QUAD_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

// İki sahneyi birleştiren geçiş shader'ı. uType: 0 fade · 1 glitch · 2 zoom · 3 whip
const MIX_FRAG = /* glsl */ `
  uniform sampler2D tA, tB;
  uniform float uMix, uSeed, uDir;
  uniform int uType;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec3 split(sampler2D t, vec2 uv, float d) {
    return vec3(texture2D(t, uv + vec2(d, 0.0)).r, texture2D(t, uv).g, texture2D(t, uv - vec2(d, 0.0)).b);
  }
  void main() {
    vec3 col;
    float m = uMix;
    #ifdef ALPHA
    float al = mix(texture2D(tA, vUv).a, texture2D(tB, vUv).a, clamp(m, 0.0, 1.0)); // saydamlık geçişlerde düz karışır (renk kendi geçişini yapar)
    #endif
    if (m <= 0.0) {
      col = texture2D(tA, vUv).rgb;
    } else if (uType == 1) {
      float amp = sin(m * 3.14159265);
      float rows = mix(10.0, 34.0, hash(vec2(floor(m * 6.0), uSeed)));
      float row = floor(vUv.y * rows);
      float n = hash(vec2(row, floor(m * 9.0) + uSeed));
      vec2 uv = vUv + vec2((n - 0.5) * 0.4 * amp * step(0.45, n + amp * 0.3), 0.0);
      float sw = step(hash(vec2(row * 1.7, 3.0 + uSeed)), m * 1.15 - 0.05);
      col = mix(split(tA, uv, 0.014 * amp), split(tB, uv, 0.014 * amp), sw);
      col += amp * 0.25 * step(0.93, hash(vec2(row, floor(m * 14.0)))) * vec3(0.5, 0.9, 1.0);
    } else if (uType == 2) {
      vec2 c = vUv - 0.5;
      float e = m * m * (3.0 - 2.0 * m);
      vec3 A = vec3(0.0), B = vec3(0.0);
      for (int i = 0; i < 16; i++) {
        float k = float(i) / 15.0;
        A += texture2D(tA, 0.5 + c * (1.0 - e * (0.5 + 0.35 * k))).rgb;
        B += texture2D(tB, 0.5 + c * (1.0 + (1.0 - e) * (0.9 + 0.6 * k))).rgb;
      }
      col = mix(A, B, smoothstep(0.3, 0.7, m)) / 16.0;
    } else if (uType == 3) {
      // Savurma: iki görüntü yan yana bir şerittir (A 0–1, B 2–3; arası aynalı devamları). Kadraj şeridin üstünden hızlanıp yavaşlayarak geçer,
      // hızı kadar yatay iz bırakır; A'dan B'ye izin en uzun olduğu yerde geçilir.
      float at = 2.0 * m * m * m * (m * (m * 6.0 - 15.0) + 10.0), smear = 6.0 * m * m * (1.0 - m) * (1.0 - m) * 10.0 * 0.1;
      vec3 sum = vec3(0.0); float j = hash(gl_FragCoord.xy);
      for (int i = 0; i < 48; i++) {
        float x = (uDir > 0.0 ? vUv.x : 1.0 - vUv.x) + at + ((float(i) + j) / 48.0 - 0.5) * smear;
        float u = x < 1.5 ? x : x - 2.0; vec2 uv = vec2(uDir > 0.0 ? u : 1.0 - u, vUv.y);
        sum += min(x < 1.5 ? texture2D(tA, uv).rgb : texture2D(tB, uv).rgb, vec3(6.0));
      }
      col = sum / 48.0;
    } else {
      col = mix(texture2D(tA, vUv).rgb, texture2D(tB, vUv).rgb, m);
    }
    #ifdef ALPHA
    gl_FragColor = vec4(min(max(col, 0.0), vec3(6.0)), al);
    #else
    gl_FragColor = vec4(min(max(col, 0.0), vec3(6.0)), 1.0); // aşırı HDR tepeleri bloom'u patlatmasın; eksi ışık olmaz, sayı olmayan piksel de (max'tan 0 çıkar) parlamaya beyaz bir leke olarak girmez
    #endif
  }
`;

/** Hazır renk ayarları: `natural` hiçbir şey yapmaz, `rich` renkleri doyurup gölgeleri koyulaştırır, parlak uçlara dokunmaz (filmlerin varsayılanı), `vivid` daha da ileri gider, `soft` pastel bırakır. */
export const GRADES = { natural: { saturation: 1, contrast: 1 }, soft: { saturation: 0.9, contrast: 0.94 }, rich: { saturation: 1.3, contrast: 1.4 }, vivid: { saturation: 1.5, contrast: 1.6 } };

/**
 * Filmin "grade" alanını okur: bir ad (GRADES), `false` (= natural) ya da { saturation, contrast } (0,2–2,5). Verilmemişse `fallback`.
 * Döner: { saturation, contrast } ya da ikisi de 1 ise null. Yanlış değer, yerini ve geçerli sözcükleri söyleyen bir hatadır.
 */
export function gradeOptions(grade, fallback = 'natural', where = 'grade') {
  const g = grade ?? fallback, num = (v, k) => { if (v == null) return 1; if (typeof v !== 'number' || !(v >= 0.2 && v <= 2.5)) throw new Error(`${where}.${k} must be a number from 0.2 to 2.5 (1 leaves the picture as it is), not ${JSON.stringify(v)}`); return v; };
  let out;
  if (g === false) out = GRADES.natural;
  else if (typeof g === 'string') { if (!GRADES[g]) throw new Error(`${where}: unknown grade "${g}" (allowed: ${Object.keys(GRADES).join(', ')}, or { saturation, contrast })`); out = GRADES[g]; }
  else if (g && typeof g === 'object' && !Array.isArray(g)) { const bad = Object.keys(g).find((k) => k !== 'saturation' && k !== 'contrast'); if (bad) throw new Error(`${where}: unknown field "${bad}" (allowed: saturation, contrast)`); out = { saturation: num(g.saturation, 'saturation'), contrast: num(g.contrast, 'contrast') }; }
  else throw new Error(`${where} must be a word (${Object.keys(GRADES).join(', ')}), false, or { saturation, contrast }, not ${JSON.stringify(g)}`);
  return out.saturation === 1 && out.contrast === 1 ? null : { ...out };
}

// Son rötuş: renk sapması, vinyet, flaş, gren, kararma. Bloom'dan sonra, ton eşlemeden önce.
const FinishShader = {
  uniforms: {
    tDiffuse: { value: null },
    uAberration: { value: 0.002 },
    uVignette: { value: 0.9 },
    uGrain: { value: 0.035 },
    uSat: { value: 1 },
    uCon: { value: 1 },
    uFlash: { value: 0 },
    uFlashColor: { value: new THREE.Color(1, 1, 1) },
    uFade: { value: 1 },
    uFrame: { value: 0 },
    uRes: { value: new THREE.Vector2(1920, 1080) },
  },
  vertexShader: QUAD_VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uAberration, uVignette, uGrain, uFlash, uFade, uFrame, uSat, uCon;
    uniform vec3 uFlashColor;
    uniform vec2 uRes;
    varying vec2 vUv;
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main() {
      vec2 c = vUv - 0.5;
      /* Renk saçağı gerçek mercekteki gibi ortada yoktur, kenara doğru büyür (uzaklığın küpü): eskiden karenin ortasında da üç kanal ayrışıyor, ince ayrıntı (ağaç, saç, yazı) bütün karede bulanıyordu. */
      vec2 off = c * dot(c, c) * 2.6 * uAberration * 4.0;
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      col *= 1.0 - uVignette * smoothstep(0.25, 0.95, length(c * vec2(1.0, 0.85)) * 1.25);
      #ifndef ALPHA
      // Renk ayarı (fx.grade); ikisi de 1 iken hiçbir şey yapılmaz. Kontrast parlaklığa uygulanır (renk tonu kaymaz), orta grinin biraz altı (0,14) çevresinde (koyu ten gölgeye düşmesin):
      // gölgeler koyulaşır, orta tonlar biraz açılır, parlak uçlar yerinde kalır (etki eksenin birkaç durak üstünde ve çok altında söner; eğri tekdüzedir).
      // Doygunluk parlaklığı korur; soluk renge tam, zaten doygun renge (doğrusal 0,85 ve üstü; ekranda kabaca 0,6) hiç, parlak uca daha az eklenir: tek kanal tavana yapışmaz,
      // akşam ışığındaki ten turuncu bir lekeye dönmez (lint: burnt-skin), soluk duran yeşil, gök ve giysi ise dolar.
      if (uSat != 1.0 || uCon != 1.0) {
        const vec3 GW = vec3(0.2126, 0.7152, 0.0722);
        float l = dot(col, GW), L = log2(max(l, 1e-5) / (uCon > 1.0 ? 0.2 : 0.14)), gain = exp2((uCon - 1.0) * (L < 0.0 ? (uCon > 1.0 ? 2.0 * L * L * L / ((L * L + 4.0) * (1.0 + L * L / 16.0)) : 0.45 * L / (1.0 + L * L / 36.0)) : L * exp(-L))); /* taban eğrisi (toe): kontrast artırılırken eksenin hemen altı (tenin gölge yanı, bir durak) neredeyse yerinde kalır, iki durak ve altı belirgin biçimde iner (rich: bir durakta %10, iki durakta %36, üç durak ve altında %50–60): ortam ışığının kaldırdığı siyahlar yerine oturur, yüz çamurlaşmaz. Kontrast azaltılırken (soft) eski eğri kalır. */
        col *= gain; l *= gain;
        float mx = max(col.r, max(col.g, col.b)), mn = min(col.r, min(col.g, col.b)), s = mx > 1e-5 ? (mx - mn) / mx : 0.0;
        float k = uSat > 1.0 ? 1.0 + (uSat - 1.0) * (1.0 - smoothstep(0.5, 0.85, s)) / (1.0 + max(l - 0.6, 0.0) * 2.0 * smoothstep(0.3, 0.55, s)) : uSat; /* parlak uçtaki fren yalnız zaten renkli olana (ten, doygun giysi): açık ve soluk renk tavana yapışmaz, tam payını alır */
        col = max(mix(vec3(l), col, k), 0.0);
      }
      #endif
      col = col * (1.0 + uFlash * 3.0) + uFlashColor * uFlash * 0.12; // flaş: gri perde değil, pozlama patlaması
      float n = hash(floor(vUv * uRes) + mod(uFrame, 977.0) * 13.7) - 0.5;
      #ifdef ALPHA
      float al = texture2D(tDiffuse, vUv).a; // renk ön çarpımlıdır: gren boş yere düşmez, kararma saydamlığa da uygulanır
      col += n * uGrain * (0.25 + min(1.0, dot(col, vec3(0.33)))) * min(al, 1.0);
      gl_FragColor = vec4(max(col * uFade, 0.0), al * uFade);
      #else
      col += n * uGrain * (0.25 + min(1.0, dot(col, vec3(0.33))));
      gl_FragColor = vec4(max(col * uFade, 0.0), 1.0);
      #endif
    }
  `,
};

// Boya katmanı: sahneyi fırça darbelerine böler, kâğıt/tuval dokusu ekler. Yazılar bu katmandan sonra çizilir.
const PaintShader = {
  uniforms: {
    tDiffuse: { value: null },
    uRes: { value: new THREE.Vector2(1920, 1080) },
    uStroke: { value: 0 }, uSize: { value: 14 }, uStretch: { value: 2.5 }, uSwirl: { value: 0 }, uAngle: { value: 0 },
    uEdge: { value: 0.25 }, uVary: { value: 0.1 }, uDetail: { value: 1 }, uSeed: { value: 0 },
    uPaper: { value: 0 }, uWeave: { value: 0 }, uPosterize: { value: 0 },
  },
  vertexShader: QUAD_VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uRes;
    uniform float uStroke, uSize, uStretch, uSwirl, uAngle, uEdge, uVary, uDetail, uSeed, uPaper, uWeave, uPosterize;
    varying vec2 vUv;
    vec2 hash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
    float hash1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash1(i), hash1(i + vec2(1.0, 0.0)), f.x), mix(hash1(i + vec2(0.0, 1.0)), hash1(i + vec2(1.0, 1.0)), f.x), f.y); }
    float fbm(vec2 p) { return 0.5 * vnoise(p) + 0.3 * vnoise(p * 2.03 + 7.1) + 0.2 * vnoise(p * 4.1 + 3.7); }
    float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
    void main() {
      vec3 src = texture2D(tDiffuse, vUv).rgb, col = src;
      vec2 px = vUv * uRes * (1080.0 / uRes.y); // 1080p eşdeğeri piksel: her çözünürlükte aynı darbe boyu
      if (uStroke > 0.0) {
        vec2 q = px / uSize, cell = floor(q);
        float best = 1e9, second = 1e9; vec2 bestSeed = q; float bestId = 0.0;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec2 c = cell + vec2(float(i), float(j));
          vec2 h = hash2(c + uSeed * 17.0);
          vec2 seed = c + 0.5 + (h - 0.5) * 0.9;
          float ang = uAngle + uSwirl * 6.2832 * fbm(seed * uSize / 260.0) + (h.x - 0.5) * 0.5;
          vec2 d = q - seed; float cs = cos(ang), sn = sin(ang);
          d = vec2(cs * d.x + sn * d.y, -sn * d.x + cs * d.y); d.x /= uStretch;
          float dist = dot(d, d);
          if (dist < best) { second = best; best = dist; bestSeed = seed; bestId = h.y; } else if (dist < second) second = dist;
        }
        vec3 dab = texture2D(tDiffuse, bestSeed * uSize / (uRes * (1080.0 / uRes.y))).rgb;
        // Ayrıntıyı koru: darbe rengi kaynaktan çok saparsa (göz, ağız, kenar) kaynağa dön.
        float keep = smoothstep(0.03, 0.14, abs(lum(dab) - lum(src)) + 0.5 * length(dab - src)) * uDetail;
        vec3 p = mix(dab, src, keep);
        p *= 1.0 + (bestId - 0.5) * 2.0 * uVary;                                   // darbeden darbeye ton farkı
        p *= 1.0 - uEdge * (1.0 - smoothstep(0.0, 0.22, sqrt(second) - sqrt(best))) * (1.0 - keep * 0.6); // darbe arası oluk
        col = mix(src, p, uStroke);
      }
      if (uPosterize > 0.0) { vec3 g = pow(max(col, 0.0), vec3(0.4545)); g = floor(g * uPosterize + 0.5) / uPosterize; col = pow(g, vec3(2.2)); }
      if (uPaper > 0.0) {
        float fib = fbm(px * vec2(0.02, 0.35)) * 0.5 + fbm(px * vec2(0.3, 0.03)) * 0.5, grain = fbm(px * 0.9);
        col *= 1.0 + uPaper * ((fib - 0.5) * 0.22 + (grain - 0.5) * 0.16);
      }
      if (uWeave > 0.0) { float w = sin(px.x * 1.9) * sin(px.y * 1.9); col *= 1.0 + uWeave * 0.09 * w * (0.6 + 0.4 * vnoise(px * 0.05)); }
      #ifdef ALPHA
      gl_FragColor = vec4(max(col, 0.0), texture2D(tDiffuse, vUv).a);
      #else
      gl_FragColor = vec4(max(col, 0.0), 1.0);
      #endif
    }
  `,
};

// Alan derinliği: odak uzaklığından uzaklaştıkça büyüyen bulanıklık dairesi. Sahne derinliğinden hesaplanır;
// örnekler altın açı sarmalıyla dizilir, öndeki net nesneler arkaya taşmasın diye kendi dairelerine göre ağırlanır.
// Sarmal (cos, sin, yarıçap) sabit bir çizelgedir: her pikselde 63 kez sinüs, kosinüs ve karekök alınmaz. (Ağırlığı sıfır örnekleri dallanarak
// atlamak denendi: GPU'da daha yavaş çıktı.)
// Örnek sayısı (n) çizilen boyutla büyür (bkz. Stage: 4K'da daire piksel olarak iki kat geniştir; 63 örnek orada aralıklı kalır ve bulanıkta ince bir desen bırakır).
const spiral = (n) => Array.from({ length: n }, (_, i) => `vec3(${[Math.cos((i + 1) * 2.39996), Math.sin((i + 1) * 2.39996), Math.sqrt((i + 1) / (n + 1))].map((v) => v.toFixed(9)).join(', ')})`).join(', ');
const dofShader = (n = 63) => ({
  uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, uNear: { value: 0.1 }, uFar: { value: 1000 }, uFocus: { value: 10 }, uSharp: { value: 0 }, uRange: { value: 10 }, uMax: { value: 12 }, uRes: { value: new THREE.Vector2(1920, 1080) } },
  vertexShader: QUAD_VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse, tDepth; uniform float uNear, uFar, uFocus, uSharp, uRange, uMax; uniform vec2 uRes; varying vec2 vUv;
    const vec3 TAP[${n}] = vec3[${n}](${spiral(n)});
    float dist(vec2 uv) { float d = texture2D(tDepth, uv).x; return uNear * uFar / (uFar - d * (uFar - uNear)); }
    /* Gerçek mercekte daire |1/z - 1/odak| ile büyür: öndeki nesne aynı uzaklıktaki arkadakinden çok daha çabuk bulanır. Yalnız uzaklık farkına bakınca (fark odaktan büyük olamaz)
       kameranın dibindeki ot ve omuz hep neredeyse net kalıyordu. Odağın arkası eskisi gibidir; eğim odakta süreklidir. */
    float coc(float z) { return clamp(max(abs(z - uFocus) - uSharp, 0.0) * (z < uFocus ? uFocus / max(z, 1e-3) : 1.0) / uRange, 0.0, 1.0) * uMax; }
    void main() {
      float z0 = dist(vUv), c0 = coc(z0);
      vec3 sum = texture2D(tDiffuse, vUv).rgb; float w = 1.0;
      #ifdef ALPHA
      float al = texture2D(tDiffuse, vUv).a;
      #endif
      if (uMax > 0.01) {
        for (int i = 0; i < ${n}; i++) {
          float r = TAP[i].z * uMax;
          vec2 uv = vUv + TAP[i].xy * r / uRes;
          float zs = dist(uv), lim = zs > z0 ? c0 : coc(zs);        // arkadaki örnek ancak bu piksel bulanıksa, öndeki örnek kendi dairesi kadar yayılır
          float k = smoothstep(r - 1.0, r + 1.0, lim + 0.5);
          sum += texture2D(tDiffuse, uv).rgb * k; w += k;
          #ifdef ALPHA
          al += texture2D(tDiffuse, uv).a * k;
          #endif
        }
      }
      #ifdef ALPHA
      gl_FragColor = vec4(sum / w, al / w);
      #else
      gl_FragColor = vec4(sum / w, 1.0);
      #endif
    }`,
});

class OverlayPass extends Pass {
  constructor(stage) { super(); this.stage = stage; this.needsSwap = false; }
  render(renderer, writeBuffer, readBuffer) {
    const o = this.stage.overlay;
    if (!o || this.stage.metering) return;
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    renderer.render(o.scene, o.camera);
    renderer.autoClear = auto;
  }
}

class StagePass extends Pass {
  constructor(stage) {
    super();
    this.stage = stage;
    this.needsSwap = false;
  }
  render(renderer, writeBuffer, readBuffer) {
    this.stage._renderScenes(renderer, this.renderToScreen ? null : readBuffer);
  }
}

const TYPES = { fade: 0, glitch: 1, zoom: 2, whip: 3 };

/**
 * Mat filmin çıkış geçişi: ton eşleme ve sRGB'den sonra, 8 bite yuvarlanmadan önce yarım basamaklık gürültü (dither). Sığ bir geçiş (düz fon, gök, duvar)
 * 8 bitte onlarca piksel genişliğinde basamaklara oturur ve şerit şerit görünür; gürültü basamağı piksel piksel dağıtır, ortalama değer aynı kalır.
 * Gürültü yalnız pikselin yerine bağlıdır (kareden kareye değişmez): kare saf kalır, video kodlayıcıya da hareket eklenmez. Tam siyah olduğu gibi kalır.
 */
function ditherOutput() {
  const pass = new OutputPass(), src = pass.material.fragmentShader, at = src.lastIndexOf('}');
  pass.material.fragmentShader = `${src.slice(0, at)}
			{ vec3 vithreeQ = fract( vec3( gl_FragCoord.xyx ) * 0.1031 ); vithreeQ += dot( vithreeQ, vithreeQ.yzx + 33.33 );
			if ( max( gl_FragColor.r, max( gl_FragColor.g, gl_FragColor.b ) ) > 0.5 / 255.0 ) gl_FragColor.rgb += ( fract( ( vithreeQ.x + vithreeQ.y ) * vithreeQ.z ) - 0.5 ) / 255.0; }
		}`;
  return pass;
}

/**
 * Saydam filmin çıkış geçişi. Ton eşleme ve sRGB eğrisi doğrusal değildir: ön çarpımlı renge uygulanırsa yarı saydam kenarlar açılır (açık hale).
 * Renk önce saydamlığa bölünür, eşlenir, sonra yeniden çarpılır: tuval, tarayıcının ve okuyucunun beklediği gibi ekran uzayında ön çarpımlıdır.
 */
function alphaOutput() {
  const pass = new OutputPass(), src = pass.material.fragmentShader, head = 'gl_FragColor = texture2D( tDiffuse, vUv );', at = src.lastIndexOf('}');
  if (!src.includes(head)) throw new Error('vithree: the output shader of this three.js version is not the one the alpha output was written for');
  pass.material.fragmentShader = `${src.slice(0, at).replace(head, `${head} float vithreeAlpha = clamp( gl_FragColor.a, 0.0, 1.0 ); gl_FragColor.rgb = vithreeAlpha > 0.0 ? gl_FragColor.rgb / vithreeAlpha : vec3( 0.0 );`)}
			// Zayıf bir ışık halesi 8 bitlik alfada birkaç basamağa sığar ve halka halka görünür: yarı saydam piksellere yarım basamaklık gürültü eklenir.
			// Tam saydam ve tam mat pikseller olduğu gibi kalır.
			float vithreeNoise = fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5;
			if ( vithreeAlpha > 0.0 && vithreeAlpha < 1.0 ) vithreeAlpha = clamp( vithreeAlpha + vithreeNoise / 255.0, 0.0, 1.0 );
			gl_FragColor = vec4( clamp( gl_FragColor.rgb, 0.0, 1.0 ) * vithreeAlpha, vithreeAlpha );
		}`;
  return pass;
}

/** Hedefteki rengi bir katsayıyla çarpan dörtgen (pozlama): yalnızca kazanç 1 değilken çizilir, varsayılan hatta yeri yoktur. */
const gainQuad = () => new FullScreenQuad(new THREE.ShaderMaterial({
  uniforms: { uGain: { value: 1 } }, vertexShader: QUAD_VERT, fragmentShader: 'uniform float uGain; void main() { gl_FragColor = vec4(vec3(uGain), 1.0); }',
  depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
}));

/**
 * Sahne sıralayıcı + post-process hattı.
 * Bir sahne: { scene: THREE.Scene, camera: THREE.Camera, update(ctx) }
 *   stage.add(sahne, { from, duration, transition: { type: 'glitch', frames: 16 } })
 * Geçiş, sahnenin başlangıç karesini ortalayarak iki sahneyi karıştırır.
 */
export class Stage {
  constructor({ renderer, width, height, base = null, samples = 4, bloom = {} }) { // base: kompozisyonun kendi boyutu ({ width, height }); çizilen boyut ondan büyükse (--scale 2) piksel ölçülü görünüm (gren) o boyuta göre kalır
    if (!base && pixelScale > 1) base = { width: width / pixelScale, height: height / pixelScale }; /* kod kompozisyonu büyütülmüş boyu doğrudan alır: kendi boyu orandan bulunur */
    this.renderer = renderer;
    this.entries = [];
    this.fx = { aberration: 0.002, vignette: 0.9, grain: 0.012, flash: 0, fade: 1, bloom: bloom.strength ?? 0.8, dof: null, grade: null }; // dof: { focus, range, max, sharp }
    // Saydam arka plan (kompozisyonda alpha: true): hat boyunca ön çarpımlı renk ve saydamlık taşınır. Kapalıyken gölgelendiriciler harfi harfine eskisidir.
    /* three.js bağlamı her zaman alfa ile açar (getContextAttributes().alpha hep true döner): saydamlık isteği temizleme alfasından okunur (runtime: comp.alpha → setClearColor(…, 0)). */
    const alpha = this.alpha = renderer.getClearAlpha?.() < 1, def = (shader) => (alpha ? { ...shader, defines: { ...shader.defines, ALPHA: '' } } : shader);

    const rt = () => {
      const t = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples, depthBuffer: true });
      t.texture.wrapS = t.texture.wrapT = THREE.MirroredRepeatWrapping;
      t.depthTexture = new THREE.DepthTexture(width, height);   // alan derinliği için
      return t;
    };
    this.rtA = rt();
    this.rtB = rt();
    this.mixQuad = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { tA: { value: null }, tB: { value: null }, uMix: { value: 0 }, uSeed: { value: 0 }, uDir: { value: 1 }, uType: { value: 0 } },
        vertexShader: QUAD_VERT,
        fragmentShader: MIX_FRAG,
        ...(alpha && { defines: { ALPHA: '' } }),
        depthTest: false,
        depthWrite: false,
      }),
    );

    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;

    this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType }));
    this.composer.addPass(new StagePass(this));
    this.dofPass = new ShaderPass(def(dofShader(base && height > base.height ? Math.min(252, Math.round(63 * (height / base.height) ** 2)) : 63)));
    this.dofPass.uniforms.uRes.value.set(width, height);
    this.dofPass.enabled = false;
    this.composer.addPass(this.dofPass);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), this.fx.bloom, bloom.radius ?? 0.6, bloom.threshold ?? 0.9);
    /* Parlama kompozisyonun kendi boyutunda hesaplanır: three'nin bulanıklık çekirdekleri doku pikseliyle ölçülüdür, 4K'da hale yarı yarıya daralıyordu (güneşin, lambanın
       çevresi). Parlak süzgeç büyük kareyi k kat küçültürken dört örnek alır (tek örnek 4×4 pikselin ortadaki 2×2'sini görür: ince parıltılar kareden kareye yanıp sönerdi). */
    /* Küçük karede (taslak, lint) de öyle: yarım boyda hale iki kat genişler, parlak bir kenar bütün resmi yıkardı (sulu boyanın kâğıdı). */
    if (base && height !== base.height) {
      const k = height / base.height, size = this.bloomPass.setSize.bind(this.bloomPass), hp = this.bloomPass.materialHighPassFilter;
      this.bloomPass.setSize = (w, h) => size(w / k, h / k); this.bloomPass.setSize(width, height);
      if (k > 1) {
        hp.uniforms.uTx = { value: new THREE.Vector2(1 / width, 1 / height) };
        hp.fragmentShader = hp.fragmentShader.replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse; uniform vec2 uTx;').replace('texture2D( tDiffuse, vUv )', '0.25 * ( texture2D( tDiffuse, vUv + uTx * vec2( 1.0, 1.0 ) ) + texture2D( tDiffuse, vUv + uTx * vec2( -1.0, 1.0 ) ) + texture2D( tDiffuse, vUv + uTx * vec2( 1.0, -1.0 ) ) + texture2D( tDiffuse, vUv - uTx ) )');
        if (!hp.fragmentShader.includes('uTx * vec2')) throw new Error('Stage: the bloom high-pass shader changed; update the 4K patch');
        hp.needsUpdate = true;
      }
    }
    this.composer.addPass(this.bloomPass);
    // Boya katmanı kapalıyken hat eskisiyle aynıdır; açıkken yazılar boyadan sonra, temiz çizilir.
    this.paintPass = new ShaderPass(def(PaintShader));
    this.paintPass.uniforms.uRes.value.set(width, height);
    this.paintPass.enabled = false;
    this.composer.addPass(this.paintPass);
    this.overlayPass = new OverlayPass(this);
    this.overlayPass.enabled = false;
    this.composer.addPass(this.overlayPass);
    this.paint = null; // { stroke, size, stretch, swirl, angle, edge, vary, detail, boil, paper, weave, posterize }
    this.finishPass = new ShaderPass(def(FinishShader));
    { const g = base && height > base.height ? base.height / height : 1; this.finishPass.uniforms.uRes.value.set(width * g, height * g); } // gren taneleri kompozisyonun kendi pikseli kadardır: 4K'da incelip kaybolmaz
    this.composer.addPass(this.finishPass);
    this.composer.addPass(alpha ? alphaOutput() : ditherOutput()); // rötuşla birleştirilmez: kazancı karede 0,05 ms, bedeli piksellerin %5'inde ±1 (aradaki yarım duyarlıklı dokunun yuvarlaması)
    this._active = null;
    this._warm = new WeakSet(); // gölgelendiricileri derlemeye verilmiş sahneler
    this.overlay = null; // { scene, camera, update?(ctx) }
    this.gain = 1;         // pozlama kazancı (bkz. exposure.js): sahneye uygulanır, başlık ve altyazıya uygulanmaz
    this.metering = false; // ölçüm karesi: kararma, flaş ve üst katman yok
    renderer.vithreeStage = this;
  }

  add(scene, { from, duration, transition = null }) {
    this.entries.push({ scene, from, duration, transition });
    this.entries.sort((a, b) => a.from - b.from);
    return this;
  }

  _resolve(frame) {
    const es = this.entries;
    let i = 0;
    while (i < es.length - 1 && es[i + 1].from <= frame) i++;
    const cur = es[i], next = es[i + 1], prev = es[i - 1];
    if (next?.transition) {
      const start = next.from - next.transition.frames / 2;
      if (frame >= start) return { a: cur, b: next, mix: (frame - start) / next.transition.frames, t: next.transition };
    }
    if (prev && cur.transition) {
      const start = cur.from - cur.transition.frames / 2;
      const mix = (frame - start) / cur.transition.frames;
      if (mix < 1) return { a: prev, b: cur, mix, t: cur.transition };
    }
    return { a: cur, b: null, mix: 0, t: null };
  }

  _update(entry, ctx) {
    const frame = ctx.frame - entry.from;
    entry.scene.update({
      ...ctx,
      frame,
      globalFrame: ctx.frame,
      time: frame / ctx.fps,
      duration: entry.duration,
      progress: Math.min(1, Math.max(0, frame / entry.duration)),
      localBeat: ctx.bpm ? ((frame / ctx.fps) * ctx.bpm) / 60 : 0,
    });
  }

  _draw(renderer, entry, target) {
    renderer.setRenderTarget(target);
    renderer.clear();
    /* Sahnenin ilk çiziminde bütün gölgelendiriciler birlikte derlemeye verilir: çizim sırasında tek tek istenince her biri bir öncekinin bitmesini bekliyor (insanlı odada 0,3 s). */
    if (!this._warm.has(entry.scene)) { this._warm.add(entry.scene); if (entry.scene.scene.isScene) { renderer.compile(entry.scene.scene, entry.scene.camera); renderer.setRenderTarget(target); } }
    renderer.render(entry.scene.scene, entry.scene.camera);
    /* Sahnenin kendi ekran geçişleri (kit/skills/screen.js): çizilen kareyi ve derinliğini okur, yerine geçecek dokuyu verir. Yoksa kare olduğu gibi kullanılır. */
    return entry.scene.screen?.(renderer, target, entry.scene.camera) ?? target.texture;
  }

  _renderScenes(renderer, target) {
    const { a, b, mix, t } = this._active;
    const u = this.mixQuad.material.uniforms;
    const texA = this._draw(renderer, a, this.rtA), texB = b ? this._draw(renderer, b, this.rtB) : texA;
    u.tA.value = texA;
    u.tB.value = texB;
    u.uMix.value = b ? mix : 0;
    u.uType.value = t ? TYPES[t.type] ?? 0 : 0;
    u.uDir.value = t?.dir ?? 1;
    u.uSeed.value = b ? b.from * 0.37 : 0;
    renderer.setRenderTarget(target);
    this.mixQuad.render(renderer);
    if (this.gain !== 1) {
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      (this.gainQuad ??= gainQuad()).material.uniforms.uGain.value = this.gain;
      this.gainQuad.render(renderer);
      renderer.autoClear = auto;
    }
    if (this.overlay && !this.overlay.crisp && !this.paint && !this._dof && !this.metering) {
      // Üst katman (altyazı, başlık): geçişlerden etkilenmez, bloom ve rötuştan geçer.
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      renderer.render(this.overlay.scene, this.overlay.camera);
      renderer.autoClear = auto;
    }
  }

  render(ctx) {
    this._active = this._resolve(ctx.frame);
    this._update(this._active.a, ctx);
    const whip = this._active.b && this._active.t?.type === 'whip', dofA = this.fx.dof;
    if (this._active.b) this._update(this._active.b, ctx);
    this.overlay?.update?.(ctx);

    const f = this.finishPass.uniforms, fx = this.fx;
    f.uAberration.value = fx.aberration;
    f.uVignette.value = fx.vignette;
    f.uGrain.value = fx.grain;
    f.uSat.value = fx.grade?.saturation ?? 1;
    f.uCon.value = fx.grade?.contrast ?? 1;
    f.uFlash.value = this.metering ? 0 : fx.flash;
    f.uFade.value = this.metering ? 1 : fx.fade;
    f.uFrame.value = ctx.frame;
    this.bloomPass.strength = fx.bloom;
    this.bloomPass.enabled = fx.bloom !== 0; // sıfır parlama kareye sıfır ekler
    // Alan derinliği yalnızca perspektif kamerada; açıkken yazılar bulanmasın diye sonradan çizilir.
    // Savurmada görüntü kayar, derinlik kaymaz: bulanıklık hız arttıkça söner; ilk yarıda A'nın, ikinci yarıda B'nin netliği geçerlidir.
    const m = this._active.mix, late = whip && m >= 0.5, cam = (late ? this._active.b : this._active.a).scene.camera, seen = whip && !late ? dofA : fx.dof;
    this._dof = seen && cam.isPerspectiveCamera ? (whip ? { ...seen, max: (seen.max ?? 10) * (1 - 16 * m * m * (1 - m) * (1 - m)) ** 4 } : seen) : null;
    this.dofPass.enabled = !!this._dof && (this._dof.max ?? 10) * (Math.min(this.rtA.width, this.rtA.height) / 1080) > 0.01; // sıfır yarıçap (bkz. lensBlur) düz kopyadır: geçiş atlanır, yazılar yine sonradan çizilir
    if (this._dof) {
      const d = this.dofPass.uniforms, D = this._dof;
      d.tDepth.value = (late ? this.rtB : this.rtA).depthTexture; d.uNear.value = cam.near; d.uFar.value = cam.far;
      d.uFocus.value = D.focus ?? 10; d.uSharp.value = D.sharp ?? 0; d.uRange.value = Math.max(1e-3, D.range ?? D.focus ?? 10); d.uMax.value = (D.max ?? 10) * (Math.min(this.rtA.width, this.rtA.height) / 1080);
    }
    this.paintPass.enabled = !!this.paint;
    this.overlayPass.enabled = !!this.paint || !!this._dof || !!this.overlay?.crisp; // crisp: yazılar parlamadan sonra, hep net çizilir
    if (this.paint) {
      const P = this.paint, u = this.paintPass.uniforms;
      u.uStroke.value = P.stroke ?? 0; u.uSize.value = P.size ?? 14; u.uStretch.value = P.stretch ?? 2.5;
      u.uSwirl.value = P.swirl ?? 0; u.uAngle.value = P.angle ?? 0; u.uEdge.value = P.edge ?? 0.25; u.uVary.value = P.vary ?? 0.1;
      u.uDetail.value = P.detail ?? 1; u.uPaper.value = P.paper ?? 0; u.uWeave.value = P.weave ?? 0; u.uPosterize.value = P.posterize ?? 0;
      u.uSeed.value = P.boil ? Math.floor(ctx.frame / P.boil) % 64 : 0; // darbeler birkaç karede bir yer değiştirir: el boyaması titreşimi
    }
    this.composer.render();
  }
}
