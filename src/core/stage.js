import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const QUAD_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

// İki sahneyi birleştiren geçiş shader'ı. uType: 0 fade · 1 glitch · 2 zoom
const MIX_FRAG = /* glsl */ `
  uniform sampler2D tA, tB;
  uniform float uMix, uSeed;
  uniform int uType;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec3 split(sampler2D t, vec2 uv, float d) {
    return vec3(texture2D(t, uv + vec2(d, 0.0)).r, texture2D(t, uv).g, texture2D(t, uv - vec2(d, 0.0)).b);
  }
  void main() {
    vec3 col;
    float m = uMix;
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
    } else {
      col = mix(texture2D(tA, vUv).rgb, texture2D(tB, vUv).rgb, m);
    }
    gl_FragColor = vec4(min(col, vec3(6.0)), 1.0); // aşırı HDR tepeleri bloom'u patlatmasın
  }
`;

// Son rötuş: renk sapması, vinyet, flaş, gren, kararma. Bloom'dan sonra, ton eşlemeden önce.
const FinishShader = {
  uniforms: {
    tDiffuse: { value: null },
    uAberration: { value: 0.002 },
    uVignette: { value: 0.9 },
    uGrain: { value: 0.035 },
    uFlash: { value: 0 },
    uFlashColor: { value: new THREE.Color(1, 1, 1) },
    uFade: { value: 1 },
    uFrame: { value: 0 },
    uRes: { value: new THREE.Vector2(1920, 1080) },
  },
  vertexShader: QUAD_VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uAberration, uVignette, uGrain, uFlash, uFade, uFrame;
    uniform vec3 uFlashColor;
    uniform vec2 uRes;
    varying vec2 vUv;
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main() {
      vec2 c = vUv - 0.5;
      vec2 off = c * (0.35 + dot(c, c) * 3.0) * uAberration * 4.0;
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      col *= 1.0 - uVignette * smoothstep(0.25, 0.95, length(c * vec2(1.0, 0.85)) * 1.25);
      col = col * (1.0 + uFlash * 3.0) + uFlashColor * uFlash * 0.12; // flaş: gri perde değil, pozlama patlaması
      float n = hash(floor(vUv * uRes) + mod(uFrame, 977.0) * 13.7) - 0.5;
      col += n * uGrain * (0.25 + min(1.0, dot(col, vec3(0.33))));
      gl_FragColor = vec4(max(col * uFade, 0.0), 1.0);
    }
  `,
};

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

const TYPES = { fade: 0, glitch: 1, zoom: 2 };

/**
 * Sahne sıralayıcı + post-process hattı.
 * Bir sahne: { scene: THREE.Scene, camera: THREE.Camera, update(ctx) }
 *   stage.add(sahne, { from, duration, transition: { type: 'glitch', frames: 16 } })
 * Geçiş, sahnenin başlangıç karesini ortalayarak iki sahneyi karıştırır.
 */
export class Stage {
  constructor({ renderer, width, height, samples = 4, bloom = {} }) {
    this.renderer = renderer;
    this.entries = [];
    this.fx = { aberration: 0.002, vignette: 0.9, grain: 0.012, flash: 0, fade: 1, bloom: bloom.strength ?? 0.8 };

    const rt = () => {
      const t = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples, depthBuffer: true });
      t.texture.wrapS = t.texture.wrapT = THREE.MirroredRepeatWrapping;
      return t;
    };
    this.rtA = rt();
    this.rtB = rt();
    this.mixQuad = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { tA: { value: null }, tB: { value: null }, uMix: { value: 0 }, uSeed: { value: 0 }, uType: { value: 0 } },
        vertexShader: QUAD_VERT,
        fragmentShader: MIX_FRAG,
        depthTest: false,
        depthWrite: false,
      }),
    );

    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;

    this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType }));
    this.composer.addPass(new StagePass(this));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), this.fx.bloom, bloom.radius ?? 0.6, bloom.threshold ?? 0.9);
    this.composer.addPass(this.bloomPass);
    this.finishPass = new ShaderPass(FinishShader);
    this.finishPass.uniforms.uRes.value.set(width, height);
    this.composer.addPass(this.finishPass);
    this.composer.addPass(new OutputPass());
    this._active = null;
    this.overlay = null; // { scene, camera, update?(ctx) }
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
    renderer.render(entry.scene.scene, entry.scene.camera);
  }

  _renderScenes(renderer, target) {
    const { a, b, mix, t } = this._active;
    const u = this.mixQuad.material.uniforms;
    this._draw(renderer, a, this.rtA);
    if (b) this._draw(renderer, b, this.rtB);
    u.tA.value = this.rtA.texture;
    u.tB.value = (b ? this.rtB : this.rtA).texture;
    u.uMix.value = b ? mix : 0;
    u.uType.value = t ? TYPES[t.type] ?? 0 : 0;
    u.uSeed.value = b ? b.from * 0.37 : 0;
    renderer.setRenderTarget(target);
    this.mixQuad.render(renderer);
    if (this.overlay) {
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
    if (this._active.b) this._update(this._active.b, ctx);
    this.overlay?.update?.(ctx);

    const f = this.finishPass.uniforms, fx = this.fx;
    f.uAberration.value = fx.aberration;
    f.uVignette.value = fx.vignette;
    f.uGrain.value = fx.grain;
    f.uFlash.value = fx.flash;
    f.uFade.value = fx.fade;
    f.uFrame.value = ctx.frame;
    this.bloomPass.strength = fx.bloom;
    this.composer.render();
  }
}
