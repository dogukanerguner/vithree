/**
 * Type declarations for `vithree` (src/core/index.js).
 *
 * Hand-written: the project itself is plain JavaScript. `node scripts/check-types.mjs` fails when an export
 * of src/core/index.js is missing here.
 *
 * three.js objects are typed through `@types/three`. It is optional: without it they degrade to `any`
 * and everything else keeps working.
 */
// @types/three kurulu değilse three türleri `any` olur; bu satır o durumda hata vermesin.
// @ts-ignore
import type * as THREE from 'three';

// ───────────────────────────────────────── Composition ─────────────────────────────────────────

/** What the audio analysis knows about one video frame. */
export interface AudioFrame {
  /** Overall loudness, 0…1 (normalised over the film). */
  level: number;
  /** Mean of the bass bands (0…5). */
  low: number;
  /** Mean of the middle bands (10…19). */
  mid: number;
  /** Mean of the treble bands (22…31). */
  high: number;
  /** `BAND_COUNT` (32) logarithmic bands, each normalised to 0…1, fast attack and slow release. */
  bands: Float32Array;
}

/** The rendered soundtrack of a composition and its per-frame analysis. */
export interface RenderedAudio {
  buffer: AudioBuffer;
  bandCount: number;
  /** Every spoken line, in order. */
  lines: { id: string; speaker: string; text: string; start: number; end: number; recorded: boolean }[];
  /** True when music, speech and effects were rendered in three contexts at the same time and summed. */
  split: boolean;
  /** The analysis of one frame (clamped to the film's length). */
  at(frame: number): AudioFrame;
}

/** Facts about the composition that are the same on every frame. `width` and `height` include the render scale. */
export interface CompositionInfo {
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
  /** `null` when the composition has no `bpm`. */
  bpm: number | null;
}

/** Argument of `setup`. */
export interface SetupContext extends CompositionInfo {
  renderer: THREE.WebGLRenderer;
  /** The rendered soundtrack, or `null` when the composition has no `audio`. */
  audio: RenderedAudio | null;
}

/** Argument of `render` and `prepare`: everything a frame may depend on. */
export interface FrameContext extends CompositionInfo {
  /** Frame number, starting at 0. */
  frame: number;
  /** `frame / fps`, in seconds. */
  time: number;
  /** Beats since the start (`time * bpm / 60`); 0 without `bpm`. */
  beat: number;
  /** `beat / 4`. */
  bar: number;
  /** The sound at this frame, or `null` when the composition has no `audio`. */
  audio: AudioFrame | null;
}

/** Passed as the second argument of a composition's `audio`. */
export interface AudioInfo {
  /** Length of the film in seconds. */
  duration: number;
  bpm: number | undefined;
  fps: number;
}

/** What `setup` returns. */
export interface CompositionInstance {
  /** Draws one frame. Must be a pure function of `ctx.frame`: no clocks, no `Math.random()`, no state between frames. */
  render(ctx: FrameContext): void;
  /** Awaited before `render` for the same frame (seeking video clips, for example). */
  prepare?(ctx: FrameContext): void | Promise<void>;
  dispose?(): void;
}

export type AudioGraph = (ctx: OfflineAudioContext, info: AudioInfo) => void | Promise<void>;
/** A sound file in a composition's `audio` list. */
export interface AudioClip {
  /** A file in `films/sfx`, `films/music`, `films/assets` or `compositions`, or a URL (`import url from './x.mp3?url'`). */
  file: string;
  /** Start, in seconds. Default 0. */
  at?: number;
  /** Volume factor. Default 1. */
  gain?: number;
  fadeIn?: number;
  fadeOut?: number;
  /** Repeats until the end of the film, or for `duration`. */
  loop?: boolean;
  /** Seconds to skip at the start of the file. */
  offset?: number;
  /** Seconds to play. */
  duration?: number;
  /** `music` steps back while a `voice` clip plays. Default `music` for a loop, else `sfx`. */
  role?: 'music' | 'voice' | 'sfx';
  /** `music`: its level under a voice, 0…1. Default 0.35. */
  duck?: number;
  /** `voice`: name and words, for `vithree audio --report`. */
  id?: string;
  text?: string;
}

/** Tuning of automatic exposure. Every field is optional. */
export interface AutoExposure {
  auto?: boolean;
  /** Mean brightness to aim for, 0…1. Default 0.42. */
  target?: number;
  /** Smallest gain. Default 0.25. */
  min?: number;
  /** Largest gain. Default 2; 1 only ever darkens. */
  max?: number;
  /** How quickly exposure may change. Default 1 (measured once a second). */
  speed?: number;
}
/** `'auto'`, a fixed gain (1 changes nothing), or a tuned auto exposure. */
export type Exposure = 'auto' | number | AutoExposure;

/** A video: its size, length and the code that draws a frame. */
export interface Composition {
  /** Name used by the studio and the CLI (`npm run render <id>`). */
  id: string;
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
  /** Enables `ctx.beat` and `ctx.bar`. */
  bpm?: number;
  /** Brightness of the picture. Off by default. Works with a `Stage`, or with any `renderer.toneMapping`. */
  exposure?: Exposure;
  /**
   * A transparent background: what the scene does not cover stays see-through (leave `scene.background` unset). `render` then writes
   * webm (VP9 with alpha) or, with `--as mov`, ProRes 4444; `still` writes a PNG with alpha. A `Stage` carries the transparency through
   * bloom, depth of field, transitions and the fade.
   */
  alpha?: boolean;
  /** Normalisation target of the soundtrack, 0…1. Default 0.89. */
  peak?: number;
  /** A function that builds a WebAudio graph, or a plain list of sound files. Rendered offline, muxed into the mp4 and analysed for `ctx.audio`. */
  audio?: AudioGraph | readonly (AudioClip | AudioGraph)[];
  /** Builds the scene once. */
  setup(ctx: SetupContext): CompositionInstance | Promise<CompositionInstance>;
  /** Extra data may ride along (`film()` adds `screenplay`, `promo()` adds `promo`). */
  [key: string]: unknown;
}

/**
 * Defines a composition. Export the result from a file in `src/compositions/` (or `compositions/` of your project).
 *
 * @example
 * export default defineComposition({
 *   id: 'spin', width: 1920, height: 1080, fps: 30, durationInFrames: 90,
 *   setup({ renderer, width, height }) {
 *     const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, width / height);
 *     return { render({ time }) { scene.rotation.y = time; renderer.render(scene, camera); } };
 *   },
 * });
 */
export function defineComposition<T extends Composition>(composition: T): T;

/** A composition attached to a canvas. */
export interface MountedComposition {
  comp: Composition;
  renderer: THREE.WebGLRenderer;
  audio: RenderedAudio | null;
  width: number;
  height: number;
  hasPrepare: boolean;
  prepareFrame(frame: number): Promise<void>;
  renderFrame(frame: number): void;
  /** Raw RGBA pixels of the last frame drawn, bottom row first. */
  readPixels<T extends ArrayBufferView>(out: T): T;
  dispose(): void;
}

/** Attaches a composition to a canvas. Used by the studio and the renderer. */
/**
 * Ties a module-level cache to the mount: `reset` runs before every `mount()`. Any cache that holds three.js
 * objects must use it, or a second mount in the same page draws in a different order than a fresh page.
 *
 * @example
 * const cache = new Map();
 * perMount(() => cache.clear());
 */
export function perMount(reset: () => void): void;

export function mount(composition: Composition, options?: { canvas?: HTMLCanvasElement | OffscreenCanvas; scale?: number }): Promise<MountedComposition>;

// ───────────────────────────────────────── Timing ─────────────────────────────────────────

/** Maps 0…1 to 0…1 (some overshoot). */
export type EasingFunction = (t: number) => number;

/** The names in `Easing`. */
export type EasingName =
  | 'linear' | 'inQuad' | 'outQuad' | 'inOutQuad' | 'inCubic' | 'outCubic' | 'inOutCubic' | 'inQuart' | 'outQuart'
  | 'inExpo' | 'outExpo' | 'inOutExpo' | 'inOutSine' | 'outBack' | 'outElastic';

/** Easing curves: `Easing.outCubic(t)`. */
export const Easing: Record<EasingName, EasingFunction>;

export function clamp(x: number, min?: number, max?: number): number;
export function lerp(a: number, b: number, t: number): number;
/** The fractional part: `x - floor(x)`. */
export function fract(x: number): number;
export function smoothstep(edge0: number, edge1: number, x: number): number;

export interface InterpolateOptions {
  /** Default `Easing.linear`. */
  easing?: EasingFunction;
  /** `'clamp'` (default) holds the end values; any other value extrapolates past them. */
  extrapolate?: 'clamp' | 'extend' | (string & {});
}

/**
 * Multi-segment mapping, clamped by default.
 *
 * @example
 * const opacity = interpolate(frame, [0, 30, 60], [0, 1, 0], { easing: Easing.outCubic });
 */
export function interpolate(x: number, input: readonly number[], output: readonly number[], options?: InterpolateOptions): number;

export interface SpringOptions {
  frame: number;
  fps: number;
  /** Frames to wait before the spring starts. Default 0. */
  delay?: number;
  /** Default 120. */
  stiffness?: number;
  /** Default 14. */
  damping?: number;
  /** Default 1. */
  mass?: number;
  /** Default 0. */
  from?: number;
  /** Default 1. */
  to?: number;
}

/**
 * An analytic damped spring: the value at `frame`, with no simulation and no state.
 *
 * @example
 * const scale = spring({ frame, fps, delay: 10, damping: 9 });
 */
export function spring(options: SpringOptions): number;

/** Local information about a time range: `local` frame, whether it is `active`, and `progress` 0…1. */
export function sequence(frame: number, from: number, duration: number): { local: number; active: boolean; progress: number };

/** A pulse that decays from 1 to 0 after each beat (or every `every` beats). */
export function beatPulse(beat: number, decay?: number, every?: number): number;

/** A seeded random number generator. `Math.random()` has no place in a video: frames must be repeatable. */
export function mulberry32(seed: number): () => number;
/** A hash of a number, 0…1. */
export function hash1(n: number): number;
/** Smooth 1D value noise, −1…1. */
export function noise1(x: number, seed?: number): number;

/** One keyframe: `[frame, value, easing of the segment that arrives here]`. `'hold'` jumps. */
export type Keyframe<T extends number | readonly number[] = number> = readonly [frame: number, value: T, easing?: EasingFunction | 'hold'];

/**
 * A keyframe track over numbers or arrays of numbers.
 *
 * @example
 * const y = track([[0, 0], [30, 2, Easing.outCubic], [60, 0, Easing.inCubic]]);
 * mesh.position.y = y(frame);
 */
export function track(keys: readonly Keyframe<number>[], options?: { easing?: EasingFunction }): (frame: number) => number;
export function track(keys: readonly Keyframe<readonly number[]>[], options?: { easing?: EasingFunction }): (frame: number) => number[];

/** Discrete values: returns the value of the last key at or before the frame. */
export function steps<T>(keys: readonly (readonly [frame: number, value: T])[]): (frame: number) => T;

/** One 0 → 1 → 0 bump that starts at frame `at` and lasts `length` frames. */
export function pulseAt(frame: number, at: number, length: number): number;

// ───────────────────────────────────────── Stage ─────────────────────────────────────────

/** Context passed to a stage scene: the composition context with `frame` and `time` local to the scene. */
export interface SceneContext extends FrameContext {
  /** Frame number in the whole film. */
  globalFrame: number;
  /** Length of the scene in frames. */
  duration: number;
  /** 0…1 through the scene. */
  progress: number;
  /** Beats since the start of the scene. */
  localBeat: number;
}

/** A scene the stage can play. */
export interface StageScene {
  scene: THREE.Scene;
  camera: THREE.Camera;
  update(ctx: SceneContext): void;
}

export type TransitionType = 'fade' | 'glitch' | 'zoom' | 'whip';

/** A transition into a scene, centred on the scene's `from` frame. */
export interface Transition {
  type: TransitionType;
  /** Length in frames. */
  frames: number;
  /** `whip`: which way the camera is thrown, 1 to the right (default) or -1 to the left. */
  dir?: 1 | -1;
}

/** A colour grade: factors applied to the finished picture, 1 changes nothing. */
export interface Grade {
  saturation: number;
  contrast: number;
}

/** The named grades: `natural` (as rendered), `soft`, `rich`, `vivid`. */
export declare const GRADES: Record<'natural' | 'soft' | 'rich' | 'vivid', Grade>;

/** Reads a `grade` option: a name, `false`, or `{ saturation, contrast }`. Returns `null` when it changes nothing; throws on a wrong value. */
export declare function gradeOptions(grade: unknown, fallback?: string, where?: string): Grade | null;

/** Depth of field for perspective cameras. */
export interface DepthOfField {
  /** Distance that is sharp, in scene units. Default 10. */
  focus?: number;
  /** Distance over which the blur grows to `max`. Defaults to `focus`. */
  range?: number;
  /** Largest blur in pixels at 1080p. Default 10. */
  max?: number;
  /** Distance on both sides of `focus` that stays fully sharp. Default 0. */
  sharp?: number;
}

/** Post-processing values, set per frame on `stage.fx`. */
export interface StageFx {
  /** Bloom strength. */
  bloom: number;
  /** Chromatic aberration. Default 0.002. */
  aberration: number;
  /** Default 0.9. */
  vignette: number;
  /** Film grain. Default 0.012. */
  grain: number;
  /** White flash, 0…1. */
  flash: number;
  /** 1 shows the picture, 0 is black. */
  fade: number;
  dof: DepthOfField | null;
  /** Colour of the finished picture: saturation and contrast factors, 1 changes nothing. `null` (default) leaves it as rendered. */
  grade: Grade | null;
}

/** Painterly post-process, set on `stage.paint`. Every field is optional. */
export interface PaintOptions {
  /** 0…1, strength of the brush strokes. */
  stroke?: number;
  /** Stroke size in pixels at 1080p. Default 14. */
  size?: number;
  /** Stroke length relative to its width. Default 2.5. */
  stretch?: number;
  swirl?: number;
  angle?: number;
  edge?: number;
  vary?: number;
  detail?: number;
  /** Strokes move every `boil` frames. */
  boil?: number;
  paper?: number;
  weave?: number;
  posterize?: number;
}

export interface StageOverlay {
  scene: THREE.Scene;
  camera: THREE.Camera;
  update?(ctx: FrameContext): void;
}

export interface StageOptions {
  renderer: THREE.WebGLRenderer;
  width: number;
  height: number;
  /** MSAA samples of the scene targets. Default 4. */
  samples?: number;
  bloom?: { strength?: number; radius?: number; threshold?: number };
}

/**
 * Scene sequencer and post pipeline: HDR targets → transition mix → depth of field → bloom → finish → tone mapping.
 *
 * @example
 * const stage = new Stage({ renderer, width, height });
 * stage.add(intro, { from: 0, duration: 90 });
 * stage.add(main, { from: 90, duration: 210, transition: { type: 'fade', frames: 20 } });
 * return { render(ctx) { stage.render(ctx); } };
 */
export class Stage {
  constructor(options: StageOptions);
  renderer: THREE.WebGLRenderer;
  entries: { scene: StageScene; from: number; duration: number; transition: Transition | null }[];
  fx: StageFx;
  /** `null` turns the painterly pass off. */
  paint: PaintOptions | null;
  /** Drawn on top of the mix: titles, subtitles. */
  overlay: StageOverlay | null;
  /** The EffectComposer behind the pipeline. */
  composer: any;
  /** Adds a scene that starts at frame `from`. */
  add(scene: StageScene, options: { from: number; duration: number; transition?: Transition | null }): this;
  render(ctx: FrameContext): void;
}

// ───────────────────────────────────────── Text ─────────────────────────────────────────

/** A font registered with `loadFont`. */
export interface FontHandle {
  family: string;
  /** The parsed outlines (opentype.js `Font`), or `null` for formats that cannot be parsed (woff2). */
  outline: any | null;
}

/** Registers a web font for canvas text and parses its outlines for 3D text (woff, ttf, otf). */
export function loadFont(family: string, url: string, descriptors?: FontFaceDescriptors): Promise<FontHandle>;

export type TextAlign = 'left' | 'center' | 'right';

/** An outline around letters. Lengths are in em. */
export interface TextStroke {
  /** Default `'rgba(0, 0, 0, 0.85)'`. */
  color?: string;
  /** Default 0.09. */
  width?: number;
}
/** A shadow under letters. Lengths are in em. */
export interface TextShadow {
  /** Default `'rgba(0, 0, 0, 0.6)'`. */
  color?: string;
  /** Default 0.14. */
  blur?: number;
  x?: number;
  /** Default 0.05. */
  y?: number;
}
/** A shape behind a text. Lengths are in em. */
export interface TextBackdrop {
  /** Default `'#000000'`. */
  color?: string;
  /** Default 0.55. */
  opacity?: number;
  /** Default 0.3. */
  padding?: number;
  /** Corner radius. Default: fully round for a pill, square for a band. */
  radius?: number | null;
  /** Default `'pill'`. */
  shape?: 'pill' | 'band';
}

export interface TextOptions {
  /** A CSS font with a pixel size. Default `'900 160px Inter'`. */
  font?: string;
  /** Height of 1em in scene units. Default 1. */
  size?: number;
  /** Default `'#ffffff'`. */
  color?: THREE.ColorRepresentation;
  /** Above 1 the text is HDR and glows with bloom. */
  intensity?: number;
  /** In em. */
  letterSpacing?: number;
  align?: TextAlign;
  /** Draw on top of everything (no depth test). */
  hud?: boolean;
  /** An outline: `true`, a colour or `{ color, width }`. */
  stroke?: boolean | string | TextStroke;
  /** A shadow: `true`, a colour or `{ color, blur, x, y }`. */
  shadow?: boolean | string | TextShadow;
  /** A pill or band behind the text: `true`, a colour or `{ color, opacity, padding, radius, shape }`. */
  backdrop?: boolean | string | TextBackdrop;
  /**
   * Draw the text with the software rasteriser, so the same frame has the same pixels on every page load
   * (a GPU-accelerated canvas draws large glyphs as GPU paths, and their edges move by ±1-2 from load to load).
   * Default `true`; `false` is the GPU canvas and is not bit-stable.
   */
  stable?: boolean;
}

/**
 * The 2D context of a canvas. With `stable: true` (the default) it is created with `willReadFrequently` (software
 * rasterisation): what is drawn has the same pixels on every page load. Only the first `getContext` call of a canvas
 * decides this. Use it for every canvas that carries text into a render.
 */
export function context2d(canvas: HTMLCanvasElement, stable?: boolean): CanvasRenderingContext2D;
/** Ratio of the drawn size to the composition's own size when it is above 1 (`--scale 2` → 2). Screen text is drawn with that many more pixels; its layout does not change. Set by `mount()`. */
export const pixelScale: number;
export function setPixelScale(scale: number): void;
/** The same ratio as a shared shader uniform: multiply anything sized in pixels (smallest particle size, paper grain, point size) by it so a `--scale 2` frame is the scale-1 picture with more detail. Pass the object itself: `uniforms: { uDensity: outputDensity }`. */
export const outputDensity: { value: number };
/** The pixel multiplier for the target being drawn right now: `outputDensity` for the frame and targets that grow with it, 1 for small fixed targets (the 80×45 exposure meter), so metering does not change with `--scale`. Call it in an object's `onBeforeRender`. */
export function targetDensity(renderer: THREE.WebGLRenderer): number;

/** Canvas-textured text. The origin is on the baseline; `userData.width` is the text width. */
export function textPlane(text: string, options?: TextOptions): THREE.Mesh;
/** One mesh per glyph (`userData.i`, `userData.x0`) for staggered animation. `userData.count` on the group. */
/** The ink of a string above and below its baseline, in units of `size`: `[up, down]`. `font` is a CSS font with a pixel size. */
export function inkOf(text: string, font: string, size?: number): [up: number, down: number];
export function textLetters(text: string, options?: TextOptions): THREE.Group;

export interface Text3dOptions {
  size?: number;
  /** Default 0.25. */
  depth?: number;
  /** Default 0.02; 0 turns the bevel off. */
  bevel?: number;
  curveSegments?: number;
  letterSpacing?: number;
}

/** Extruded 3D text, one mesh per glyph. The font needs outlines (woff, ttf, otf). */
export function text3d(font: FontHandle, text: string, material: THREE.Material, options?: Text3dOptions): THREE.Group;

/** Random points inside a text, for particle targets. `points` holds x, y pairs; x spans −0.5…0.5. */
export function sampleTextPoints(text: string, count: number, random: () => number, options?: { font?: string; letterSpacing?: number; stable?: boolean }): { points: Float32Array; aspect: number };

// Hud ve Subtitles birer three.js sınıfıdır. `class … extends THREE.Group` yerine tür + kurucu olarak bildirilir:
// @types/three kurulu değilken taban sınıfın üyeleri kaybolmasın, tür `any` olarak kalsın diye.

/** A camera-locked 2D layer: y ∈ [−1, 1], x ∈ [−aspect, aspect]. The camera must be in the scene. */
export type Hud = THREE.Group & {
  camera: THREE.PerspectiveCamera;
  distance: number;
  /** Call when the camera's field of view changes. */
  sync(): void;
};
/**
 * @example
 * scene.add(camera);
 * const hud = new Hud(camera, 10);
 * hud.add(textPlane('SCORE', { size: 0.1, hud: true }));
 */
export const Hud: new (camera: THREE.PerspectiveCamera, distance?: number) => Hud;

// ───────────────────────────────────────── GLSL ─────────────────────────────────────────

/** GLSL source of 3D simplex noise: `float snoise(vec3)`. */
export const SNOISE: string;
/** GLSL source of a cosine palette: `vec3 palette(float t, vec3 a, vec3 b, vec3 c, vec3 d)`. */
export const PALETTE: string;

// ───────────────────────────────────────── Cartoon look ─────────────────────────────────────────

/** Merges vertices and recomputes normals (outlines need smooth normals). Returns a new geometry. */
export function smoothNormals(geometry: THREE.BufferGeometry, tolerance?: number): THREE.BufferGeometry;
/** The gradient map of a cel-shaded material. `floor` is the darkest step, 0…1 (default 0.42). */
export function toonRamp(steps?: number, floor?: number): THREE.DataTexture;

export interface ToonOptions {
  /** Shading steps. Default 3. */
  steps?: number;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  /** `false` keeps the rim light off this material (grounds, walls, backdrops). Default true. */
  rim?: boolean;
  /** Any other `MeshToonMaterial` parameter: `map`, `vertexColors`, `fog`, `transparent`… */
  [parameter: string]: unknown;
}

/**
 * A cel-shaded material.
 *
 * @example
 * const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), toon('#ff5d73'));
 * outline(ball);
 */
export function toon(color: THREE.ColorRepresentation, options?: ToonOptions): THREE.MeshToonMaterial;
/**
 * The rim light of every cel-shaded material: a thin bright edge on the side that faces `direction`, which lifts a figure off the ground and the
 * backdrop. `strength` 0 turns it off (the default; `createSet` sets it for the cartoon sets).
 */
export function setToonRim(color?: THREE.ColorRepresentation, strength?: number, direction?: THREE.Vector3 | null): void;
/** The same rim light for one scene only, and only on its cast (objects under `userData.actor`): a dark room. Call it before the first frame. */
export function sceneRim(scene: THREE.Scene, color: THREE.ColorRepresentation, strength: number, direction: THREE.Vector3): void;

export interface OutlineOptions {
  /** Fraction of the screen height. Default 0.0045 (about 2 px at 1080p). */
  thickness?: number;
  color?: THREE.ColorRepresentation;
  /** Width / height of the output. Default 16 / 9. */
  aspect?: number;
}

/** Draws ink lines around an object and its meshes. Honours `userData.noOutline` and `userData.outlineScale`. */
export function outline<T extends THREE.Object3D>(root: T, options?: OutlineOptions): T;

/** A drawing style: shading steps and line. */
export interface DrawingStyle {
  steps?: number;
  floor?: number;
  /** `false` removes the outlines; an object redraws them. */
  outline?: false | { color?: THREE.ColorRepresentation; thickness?: number };
}

/** Redraws a ready-made object in another style: shading steps and outline. */
export function restyle<T extends THREE.Object3D>(root: T, style?: DrawingStyle, aspect?: number): T;

// ───────────────────────────────────────── Voice ─────────────────────────────────────────

/** A spoken line: its timing, a mouth-opening function and a way to write it into an audio context. */
export interface SpokenLine {
  text: string;
  /** Seconds. */
  start: number;
  end: number;
  /** URL of the recording (recorded lines only). */
  file?: string;
  /** Mouth opening at a time, 0…1. */
  mouth(time: number): number;
  /** Writes the sound into an (offline) audio context. `buffer` is the decoded recording of a recorded line. */
  render(ctx: BaseAudioContext, destination: AudioNode, buffer?: AudioBuffer): void;
}

export interface SpeechOptions {
  /** Start time in seconds. */
  at?: number;
  /** Base frequency in Hz. Default 320. */
  pitch?: number;
  /** Letters per second. Default 13. */
  rate?: number;
  /** Default `'triangle'`. */
  wave?: OscillatorType;
  /** Default 0.22. */
  gain?: number;
  /** Range of the melody in semitones. Default 7. */
  spread?: number;
  /** Scales the formant frequencies: below 1 a bigger, darker voice; above 1 a smaller one. Default 1. */
  formant?: number;
}

/**
 * A synthesized "animalese" line. The timing is known ahead, so lip sync needs no audio analysis.
 *
 * @example
 * const line = speech('Hello there!', { at: 2.5, pitch: 420 });
 * line.render(audioCtx, audioCtx.destination);   // inside audio()
 * face.mouth = line.mouth(ctx.time);              // inside render()
 */
export function speech(text: string, options?: SpeechOptions): SpokenLine;

/**
 * Synthesizes the lines ahead in small offline contexts, one buffer per line; `render()` then plays the buffer. Keeps long films fast.
 * The films' own `script` lines are baked for you. `silent` marks the lines as ready without a sound (for stems without the voice).
 */
export function bakeSpeech(ctx: BaseAudioContext, lines: readonly SpokenLine[], options?: { silent?: boolean }): Promise<void>;

export interface RecordedOptions {
  at?: number;
  /** Length of the recording in seconds. */
  duration: number;
  /** Mouth-opening envelope of the recording at 60 Hz (made by `vithree voice`). */
  env: ArrayLike<number>;
  /** Silence at the start of the recording, in seconds. */
  lead?: number;
  file?: string;
  gain?: number;
  /** Semitones, −12…12. Default 0. */
  pitch?: number;
  /** Speed; the line lasts `duration / tempo`. Default 1. */
  tempo?: number;
}

/** Changes the pitch (semitones) and the speed of a mono recording. Deterministic; the result is `samples.length / tempo` long. */
export function shiftVoice(samples: ArrayLike<number>, sampleRate: number, options?: { pitch?: number; tempo?: number }): Float32Array;

/** The recorded counterpart of `speech()`: same interface, the sound comes from a file. */
export function recorded(text: string, options: RecordedOptions): SpokenLine;

// ───────────────────────────────────────── Rigged models ─────────────────────────────────────────

/** One entry of an actor's schedule. A cue plays until the next one starts. */
export interface ActorCue {
  /** Clip name. */
  clip: string;
  /** Start frame. */
  from: number;
  /** Cross-fade in frames. */
  fade?: number;
  /** Default true. */
  loop?: boolean;
  /** Default 1. */
  speed?: number;
}

export interface Actor {
  root: THREE.Object3D;
  /** Clip names. */
  clips: string[];
  schedule(cues: readonly ActorCue[]): this;
  seek(frame: number, fps: number): void;
}

/**
 * Loads a glTF and plays its clips on a schedule, by frame number.
 *
 * @example
 * const robot = await loadActor('/models/RobotExpressive.glb');
 * robot.schedule([{ clip: 'Idle', from: 0 }, { clip: 'Walking', from: 90, fade: 12 }]);
 * robot.seek(frame, fps);
 */
export function loadActor(url: string): Promise<Actor>;
export function createActor(root: THREE.Object3D, clips: readonly THREE.AnimationClip[]): Actor;

export interface LoadedModel {
  /** Add this to your scene. */
  root: THREE.Group;
  /** The glTF scene inside `root`. */
  scene: THREE.Group;
  clips: Record<string, THREE.AnimationClip>;
  /** Clip names. */
  names: string[];
  /** Size of the bounding box after scaling. */
  size: THREE.Vector3;
  mixer: THREE.AnimationMixer;
  /** Sets the skeleton to one clip at a time in seconds (looping). Keeps no state. */
  pose(name: string, time: number): void;
  /** A weighted mix: `[[name, time, weight], …]`. */
  blend(list: readonly (readonly [name: string, time: number, weight?: number])[]): void;
}

/**
 * Loads a glTF/GLB (Draco supported) whose animations are driven by time, not by a clock.
 *
 * @example
 * const fox = await loadModel('/models/Fox.glb', { height: 1.25 });
 * scene.add(fox.root);
 * fox.pose('Run', time);
 */
export function loadModel(url: string, options?: { shadows?: boolean; height?: number | null }): Promise<LoadedModel>;

// ───────────────────────────────────────── Overlay, subtitles, sky ─────────────────────────────────────────

export interface Overlay {
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;
  aspect: number;
  /** Adds an object and, optionally, a function that updates it every frame. Returns the object. */
  add<T extends THREE.Object3D>(object: T, update?: ((ctx: FrameContext) => void) | null): T;
  update(ctx: FrameContext): void;
}

/** A 2D layer over the scenes (`stage.overlay = overlay`): y ∈ [−1, 1], x ∈ [−aspect, aspect]. */
export function createOverlay(aspect: number): Overlay;

export interface SubtitleLine {
  /** First frame. */
  from: number;
  /** Frame after the last one. */
  to: number;
  /** Frame in which the speech ends; the pages of a long line are spread over the time up to it. Default `to`. */
  end?: number;
  text: string;
  speaker?: string;
  /** Colour of the speaker tag. */
  color?: string;
  /** A narrator's line: drawn in italics, in `textColor`. */
  italic?: boolean;
  textColor?: string;
}

/** Colours and shape of the subtitle pill. */
export interface SubtitleStyle {
  font?: string;
  bg?: string;
  text?: string;
  label?: string;
  border?: string;
  borderWidth?: number;
  radius?: number;
}

/** How subtitles look. With any of these set, long lines wrap and the box fits the frame. */
export interface SubtitleLook {
  /** The pill behind the text. Default `true`; without it the text gets a thin stroke and a soft shadow. */
  box?: boolean;
  /** The speaker's name before the line. Default `true`. */
  speaker?: boolean;
  /** Rows a line may wrap into, 1 to 4. Default 2. */
  maxLines?: number;
  /** 1 is the default size. */
  size?: number;
  /** Default `'bottom'`. A number is a height from −1 to 1. */
  position?: 'bottom' | 'top' | 'middle' | number;
  /** A CSS font with a pixel size. In `film()` also the name of a typeface. */
  font?: string;
  color?: string;
  stroke?: boolean | string | TextStroke;
  shadow?: boolean | string | TextShadow;
  /** Colour of the pill. */
  background?: string;
  /** `true`, or a language code whose rules to use (`'tr'`). */
  uppercase?: boolean | string;
}

export interface SubtitlesOptions extends SubtitleLook {
  aspect?: number;
  /** Vertical position, −1…1. Default −0.76. */
  y?: number;
  /** Default `'700 62px Inter'`. */
  font?: string;
  height?: number;
  style?: SubtitleStyle;
}

/** Splits the lines that do not fit into pages that follow the speech. `end` on a line is the frame its speech ends (default `to`). */
export function pageLines(lines: readonly SubtitleLine[], fits: (line: SubtitleLine) => boolean): (SubtitleLine & { page?: readonly [index: number, count: number] })[];

/** Subtitles on an overlay. Call `update(ctx)` every frame. */
export type Subtitles = THREE.Mesh & {
  lines: readonly SubtitleLine[];
  current: SubtitleLine | null;
  /** Does the line fit its box? Sizes in canvas pixels. */
  layout(line: SubtitleLine): { fits: boolean; rows: string[]; width: number; max: number };
  update(ctx: { frame: number }): void;
};
/**
 * @example
 * const subs = new Subtitles([{ from: 30, to: 90, text: 'Hello!', speaker: 'PIP' }], { aspect: width / height });
 * overlay.add(subs, (ctx) => subs.update(ctx));
 */
export const Subtitles: new (lines: readonly SubtitleLine[], options?: SubtitlesOptions) => Subtitles;

export interface SkyDomeOptions {
  /** Linear `[r, g, b]`. */
  top?: readonly [number, number, number];
  bottom?: readonly [number, number, number];
  glow?: readonly [number, number, number];
  glowPow?: number;
  /** Brightness of the stars; 0 for none. */
  stars?: number;
  /** A Milky Way: a cloudy band through the direction `at`, running towards `along`. */
  milky?: { at?: readonly [number, number, number]; along?: readonly [number, number, number]; strength?: number; seed?: number } | null;
}

/** A gradient sky with stars. */
export function skyDome(options?: SkyDomeOptions): THREE.Mesh;

// ───────────────────────────────────────── Audio ─────────────────────────────────────────

/** Number of frequency bands in `ctx.audio.bands`. */
export const BAND_COUNT: 32;
/** Renders a composition's `audio` offline and analyses it. For tooling. */
export function renderAudio(composition: Composition, options?: { stem?: 'music' | 'voice' | 'sfx' | null; raw?: boolean; bare?: boolean; serial?: boolean }): Promise<RenderedAudio>;
/** AudioBuffer → 16-bit PCM WAV. */
export function encodeWav(buffer: AudioBuffer): ArrayBuffer;
/** Decodes an audio file (mp3, wav, m4a…) for use inside `audio(ctx)`. */
export function loadAudio(ctx: BaseAudioContext, url: string): Promise<AudioBuffer>;

// ───────────────────────────────────────── Video clips ─────────────────────────────────────────

export interface VideoClip {
  video: HTMLVideoElement;
  texture: THREE.VideoTexture;
  /** Seconds. */
  duration: number;
  frames: number;
  width: number;
  height: number;
  aspect: number;
  /** Brings the frame at `time` seconds into the texture. Await it in `prepare(ctx)`. With `parts`, `time` is a time of the source. */
  seek(time: number): Promise<void>;
  /** The frame shown at `time` seconds: a frame of the clip (looped or held at the end), or with `parts` a frame of the source. */
  frameAt(time: number): number;
  /** With `parts`: is frame `n` of the source in the file? Always true for a whole clip. */
  has(n: number): boolean;
}

/**
 * Loads a video as a texture that is driven by frame number, so a film can play inside another film.
 *
 * @example
 * const clip = await loadClip('/promo/catch.mp4');
 * return { async prepare(ctx) { await clip.seek(ctx.time); }, render(ctx) { renderer.render(scene, camera); } };
 *
 * `parts` is for a file that holds only some frame ranges of a longer source, one after the other (`[[first, last], …]`, both ends
 * included): `seek` still takes the time of the source and `has(n)` says whether a frame is in the file. Loading throws when the
 * length of the file is not the sum of the parts. A clip with parts does not loop.
 */
export function loadClip(url: string, options?: { fps?: number; loop?: boolean; parts?: [number, number][] }): Promise<VideoClip>;

/** Integrated loudness of a buffer in LUFS (ITU-R BS.1770: K-weighting, 400 ms blocks, absolute and relative gates). */
export function loudness(buffer: AudioBuffer): number;
