/**
 * Type declarations for `vithree/kit` (src/kit/index.js): screenplays, promos and the building blocks behind them.
 *
 * Hand-written: the project itself is plain JavaScript. `node scripts/check-types.mjs` fails when an export of
 * src/kit/index.js is missing here, or when a name in the source vocabularies (actions, shots, kinds, sets,
 * templates…) is missing from the unions below.
 *
 * To check a plain object in a JavaScript file, annotate it with the JSDoc tag
 * `@type {import('vithree/kit').Screenplay}` (or `Promo`). `film({ … })` checks more: it knows the cast,
 * so a step that names somebody who is not in it is an error.
 */
// @types/three kurulu değilse three türleri `any` olur; bu satır o durumda hata vermesin.
// @ts-ignore
import type * as THREE from 'three';
import type { Composition, DrawingStyle, Exposure, LoadedModel, PaintOptions, SpokenLine, StageFx, SubtitleLook, SubtitleStyle } from './index.js';

// Çıkarım yapılmayan konum: kadro adları yalnızca `cast` anahtarlarından çıkarılır, adımlardan değil.
type Fixed<T> = [T][T extends any ? 0 : never];

/** A position on the ground: `[x, z]`. The camera looks from `+z`; keep actors within about x ∈ [−6, 6], z ∈ [−2, 2]. */
export type GroundPoint = readonly [x: number, z: number];
/** A word or a number that seeds a generator: the same seed always gives the same result. */
export type Seed = string | number;

// ───────────────────────────────────────── Patterns and palettes ─────────────────────────────────────────

/** The built-in pattern generators (`make:` family). */
export type MakerName =
  | 'dots' | 'rings' | 'stripes' | 'checker' | 'gingham' | 'tartan' | 'chevron' | 'herringbone' | 'scales' | 'seigaiha'
  | 'asanoha' | 'shippo' | 'triangles' | 'truchet' | 'maze' | 'bauhaus' | 'quilt' | 'memphis' | 'terrazzo' | 'confetti'
  | 'honeycomb' | 'cubes' | 'stars' | 'argyle' | 'bricks' | 'basket' | 'waves' | 'kilim' | 'plus' | 'petals' | 'hatch'
  | 'grid' | 'contour' | 'cells' | 'giraffe' | 'camo' | 'cow' | 'zebra' | 'leopard' | 'marble' | 'wood';

/** The GeoPattern generators (`geo:` family). */
export type GeoName =
  | 'octogons' | 'overlappingCircles' | 'plusSigns' | 'xes' | 'sineWaves' | 'hexagons' | 'overlappingRings' | 'plaid'
  | 'triangles' | 'squares' | 'concentricCircles' | 'diamonds' | 'tessellation' | 'nestedSquares' | 'mosaicSquares' | 'chevrons';

export type PatternFamily = 'make' | 'hero' | 'geo' | 'icon';

/**
 * A pattern name: `'kilim'`, `'make:kilim'`, `'hero:topography'`, `'geo:hexagons'`, `'icon:star,heart'`.
 * Hero Patterns and Phosphor icon names are too many to list; see `HERO_NAMES` and `ICON_NAMES`.
 */
export type PatternName = MakerName | `make:${MakerName}` | `hero:${string}` | `geo:${GeoName}` | `icon:${string}` | (string & {});

/** A palette: `'chromotome:saami'`, `'saami'`, `'nice:42'`, `'wada:120'`, `'riso:7'`, a number (seed) or a list of colours (background first). */
export type PaletteSpec = `chromotome:${string}` | `nice:${number}` | `wada:${number}` | `riso:${number}` | (string & {}) | number | readonly string[] | { id?: string; colors?: readonly string[]; background?: string; ink?: string };

export interface PatternOptions {
  /** `"<family>:<name>"` or a bare name; a number picks family, pattern and palette from the seed. */
  use?: PatternName | number;
  /** Another seed, another variation of the same pattern. */
  seed?: Seed;
  /** `[background, colour, colour, …]`. */
  colors?: readonly string[];
  /** A palette instead of colours. */
  palette?: PaletteSpec;
  /** 0…1: how far the colours stand out from the background. */
  contrast?: number;
  /** Width of one tile in scene units (walls default to 4, floors to 3, fabric to 0.6). */
  scale?: number;
  /** Motifs across one tile. */
  n?: number;
  /** Icons only. */
  weight?: 'fill' | 'regular' | 'duotone';
  /** Icons only. */
  layout?: 'grid' | 'brick' | 'toss';
  /** Icons only: rotation in degrees. */
  rotate?: number;
  background?: string;
  opacity?: number;
  /** Canvas size in pixels. Default 1024. */
  size?: number;
  [key: string]: unknown;
}

/** A seamless pattern: a name, a seed number, or an object. See docs/patterns.md. */
export type PatternSpec = PatternName | number | PatternOptions;

export interface Palette {
  id: string;
  /** Colours other than the background, as lower-case hex. */
  colors: string[];
  background: string;
  /** The colour that reads best on the background. */
  ink: string;
  dark: boolean;
}

/**
 * A ready-made palette.
 *
 * @example
 * palette('wada:120');   // { id, colors, background, ink, dark }
 */
export function palette(spec?: PaletteSpec): Palette;

/** Number of palettes per source. */
export const PALETTE_SOURCES: { chromotome: number; nice: number; wada: number; riso: number };
/** How many palettes a plain number can index. */
export const PALETTE_COUNT: number;
/** Names of the chromotome palettes. */
export const PALETTE_NAMES: string[];
/** `'#rrggbb'` or `'#rgb'` → `[r, g, b]`, 0…255. */
export function rgb(hex: string): [number, number, number];
/** `[r, g, b]` (0…255) → `'#rrggbb'`. */
export function hex(rgb: readonly [number, number, number]): string;
/** Mixes two hex colours; `t` = 0 gives `a`, 1 gives `b`. */
export function mix(a: string, b: string, t: number): string;
/** Relative luminance, 0…1. */
export function luma(color: string): number;
/** WCAG contrast ratio, 1…21. */
export function contrast(a: string, b: string): number;

export interface Pattern {
  texture: THREE.CanvasTexture;
  canvas: HTMLCanvasElement;
  /** Height / width of one tile. */
  aspect: number;
  /** Resolves when the pattern is drawn (hero, geo and icon patterns draw asynchronously). */
  ready: Promise<void>;
  /** `"<family>:<name>"`. */
  id: string;
  /** The resolved options. */
  spec: PatternOptions & { family: PatternFamily; name: string; seed: number };
  palette: Palette;
  colors: { bg: string; fg: string[]; c(i: number): string };
  /** A copy of the texture with its own repeat. Without `repeatY` it follows the tile's aspect. */
  use(repeatX?: number, repeatY?: number, rotation?: number): THREE.CanvasTexture;
  /** A texture that covers a `width × height` surface (scene units) with tiles `tile` wide. */
  cover(width: number, height: number, tile?: number): THREE.CanvasTexture;
}

/**
 * A tileable pattern texture. A pure function of its spec: the same spec draws the same pixels.
 *
 * @example
 * const pat = createPattern({ use: 'kilim', palette: 'chromotome:saami', seed: 7 });
 * floor.material.map = pat.cover(20, 20, 2);
 * await patternsReady();
 */
export function createPattern(spec: PatternSpec, defaults?: PatternOptions): Pattern;
/** Waits for patterns that draw asynchronously. `film()` and `promo()` do this for you. */
export function patternsReady(): Promise<unknown[]>;

export const MAKER_NAMES: MakerName[];
export const HERO_NAMES: string[];
export const GEO_NAMES: GeoName[];
/** The 1,500 Phosphor icon names. */
export const ICON_NAMES: string[];
export const PATTERN_FAMILIES: { make: MakerName[]; hero: string[]; geo: GeoName[]; icon: string[] };

/** Pins parts of a design. */
export interface DesignOptions {
  seed?: Seed;
  palette?: PaletteSpec;
  wall?: PatternSpec;
  floor?: PatternSpec;
  /** A furnished room or a generated outdoor world. */
  place?: 'room' | 'world';
  /** `false` keeps the stock character builds. */
  people?: boolean;
}

/** `"design"` on a film, a scene or an ad: any word or number, or an object that pins parts of it. `false` is no design. */
export type DesignSpec = Seed | boolean | DesignOptions;

export interface Design {
  seed: number;
  palette: Palette;
  backdrop: string;
  ink: string;
  place: 'room' | 'world';
  people: boolean;
  wall: PatternOptions;
  floor: PatternOptions;
  cast: { seed: number; color: string; accent: string; pattern: PatternOptions | null }[];
}

/**
 * A whole art direction from one seed: palette, wall, floor and cast outfits.
 *
 * @example
 * design('fiesta', { cast: 3 });
 */
export function design(seed?: Seed | DesignOptions, options?: { cast?: number }): Design;

// ───────────────────────────────────────── Typefaces ─────────────────────────────────────────

/** The title and text pairings. Any other word or number is a seed that picks one. */
export type TypefaceName =
  | 'inter' | 'bebas' | 'anton' | 'archivo' | 'dm-serif' | 'abril' | 'righteous' | 'fredoka' | 'baloo' | 'grotesk' | 'syne'
  | 'unbounded' | 'bungee' | 'pacifico' | 'lilita' | 'rubik' | 'oswald' | 'caveat' | 'pixel' | 'slab' | 'playfair'
  | 'fraunces' | 'cinzel' | 'cormorant' | 'zen';

export type TypefaceSpec = TypefaceName | (string & {}) | number;

export interface TypefaceFont {
  /** Fontsource package name. */
  pkg: string;
  family: string;
  weight: number;
  style: 'normal' | 'italic';
}

export interface Typeface {
  id: TypefaceName;
  display: TypefaceFont;
  body: TypefaceFont;
  /** Letter spacing of titles, in em. */
  spacing: number;
  /** CSS font of the title face at a pixel size. */
  title(px: number): string;
  /** CSS font of the text face at a pixel size. */
  text(px: number): string;
}

export const TYPEFACE_NAMES: TypefaceName[];
/** A typeface by name, or picked by a seed. */
export function typeface(spec?: TypefaceSpec): Typeface;
/** Loads the font files of a typeface (once). */
export function loadTypeface(typeface: Typeface): Promise<unknown[]>;

// ───────────────────────────────────────── Characters ─────────────────────────────────────────

/** Characters built by `createCharacter`. `dog`, `cat` and `animal` walk on four legs. */
export type CharacterKind = 'robot' | 'critter' | 'blob' | 'kid' | 'bird' | 'creature' | 'person' | 'dog' | 'cat' | 'animal';
export type QuadKind = 'dog' | 'cat' | 'animal';
/** Props that join the cast. */
export type PropKind = 'ball' | 'gift' | 'balloon' | 'umbrella' | 'sign' | 'book' | 'phone' | 'plate' | 'tray' | 'letter' | 'key' | 'flower' | 'bouquet' | 'bag' | 'lantern' | 'toy' | 'shape' | FoodKind;
/** Props that `eat` takes bites of. */
export type FoodKind = 'apple' | 'carrot' | 'bone' | 'fish' | 'cake' | 'cup' | 'bowl';
/** Everything a cast member can be. `model` is a rigged glTF character, `cutout` a flat picture or a transparent video. */
export type CastKind = CharacterKind | 'model' | 'cutout' | PropKind;
/** Which way the drawing of a `cutout` looks. */
export type CutoutFacing = 'right' | 'left' | 'front';
/** Pictures of a `cutout`: file names in `films/assets/`, or row numbers of a sprite sheet with `grid`. */
export type CutoutFrames = Partial<Record<'idle' | 'talk' | 'walk', string | readonly string[] | number>>;

export type Mood = 'normal' | 'happy' | 'sad' | 'wow' | 'angry' | 'scared' | 'sleepy' | 'shy' | 'proud' | 'disgusted' | 'curious';
/** What a `person` can sit on. */
export type SeatName = 'stool' | 'chair' | 'log' | 'rock' | 'ground' | 'sofa' | 'armchair' | 'bench' | 'bed';
export type Ears = 'none' | 'bolts' | 'bunny' | 'bear' | 'human' | 'cat' | 'horns' | 'round' | 'floppy';
export type Hair = 'short' | 'bob' | 'long' | 'spiky' | 'bun' | 'pigtails' | 'none';
export type Hat = 'cap' | 'party' | 'beanie' | 'crown' | 'top';
export type Tail = 'none' | 'ball' | 'stub' | 'long' | 'fluffy' | 'curl';
export type Nose = 'none' | 'button' | 'big' | 'triangle';
export type Topper = 'none' | 'antenna' | 'twin' | 'sprout' | 'tuft';
/** Two-legged kinds wear `glasses`, `scarf`, `bowtie`, `backpack`, `bow`, `headphones`; four-legged kinds `collar`, `scarf`, `bowtie`, `glasses`, `bow`. Any other pairing is an error. */
export type Accessory = 'glasses' | 'scarf' | 'bowtie' | 'backpack' | 'bow' | 'headphones' | 'collar';
export type Snout = 'none' | 'short' | 'long' | 'wide' | 'pig';
export type Markings = 'none' | 'socks' | 'patch' | 'mask' | 'spots' | 'wool';
/** `breed` of a dog or a cat drawn with `style: 'real'`. */
export type BeastBreed = 'retriever' | 'shepherd' | 'beagle' | 'husky' | 'corgi' | 'dalmatian' | 'tabby' | 'ginger' | 'tuxedo' | 'siamese' | 'calico' | 'black' | 'persian';
export type AnimalSpecies = 'fox' | 'bunny' | 'pig' | 'sheep' | 'bear' | 'cow' | 'mouse' | 'deer';
/** Bundled rigged models for `kind: 'model'`. */
export type ModelPreset = 'robot' | 'fox';

export type PersonAge = 'toddler' | 'child' | 'teen' | 'adult' | 'elder';
export type PersonBuild = 'thin' | 'slim' | 'average' | 'sturdy' | 'heavy' | 'large';
/** Where the empty hands of a standing person rest. */
export type PersonStance = 'crossed' | 'hips' | 'clasped' | 'behind';
export type PersonBeard = 'stubble' | 'moustache' | 'goatee' | 'short' | 'full' | 'long';
export type PersonAid = 'cane' | 'wheelchair';
export type PersonHairStyle = 'bald' | 'buzz' | 'short' | 'crop' | 'spiky' | 'bob' | 'long' | 'wavy' | 'ponytail' | 'bun' | 'braids' | 'braid' | 'curly' | 'afro';
export interface PersonHair { style?: PersonHairStyle; color?: string; /** Length factor, 0.4…1.8. */ length?: number; bangs?: boolean; /** Side of the parting. */ side?: 1 | -1; /** Colour towards the ends. */ tips?: string; /** Colour of the hair tie. */ tie?: string }
export interface PersonFace { eyes?: string; nose?: 'normal' | 'small' | 'big' | 'long'; /** A shape or a colour. */ lips?: 'normal' | 'thin' | 'full' | (string & {}); brows?: 'normal' | 'thin' | 'thick' | 'none'; browColor?: string; freckles?: boolean | number; /** A style, or stubble 0…1. */ beard?: PersonBeard | boolean | number; beardColor?: string; wrinkles?: number; lashes?: number; makeup?: number }
export type PersonFabric = 'cotton' | 'knit' | 'denim' | 'wool' | 'puffer' | 'leather' | 'fleece' | 'vinyl';
/** A garment: a style, a `#colour`, `'none'` / `false`, or an object. */
export type Garment<S extends string, X = {}> = S | 'none' | `#${string}` | boolean | ({ style?: S; color?: string; color2?: string; fabric?: PersonFabric; pattern?: PatternSpec | false; stripes?: boolean | number } & X);
/** Fields that only `kind: 'person'` reads. */
export interface PersonOptions {
  age?: PersonAge;
  sex?: 'female' | 'male';
  face?: PersonFace;
  top?: Garment<'tshirt' | 'shirt' | 'sweater' | 'turtleneck' | 'hoodie' | 'polo' | 'uniform', { sleeves?: 'none' | 'short' | 'long'; /** hoodie: the hood is up. */ hood?: boolean; badge?: boolean }>;
  bottom?: Garment<'trousers' | 'jeans' | 'shorts' | 'leggings' | 'skirt'>;
  /** Instead of `top` and `bottom`; the style is the length. */
  dress?: Garment<'short' | 'knee' | 'midi' | 'long', { sleeves?: 'none' | 'short' | 'long' }>;
  coat?: Garment<'coat' | 'parka' | 'puffer' | 'raincoat', { buttons?: string; fur?: string; hood?: boolean }>;
  apron?: Garment<'bib' | 'waist'>;
  stance?: PersonStance;
  /** A walking stick, or a wheelchair for the whole film. */
  aid?: PersonAid | { kind?: PersonAid; color?: string };
  shoes?: Garment<'sneakers' | 'boots' | 'shoes' | 'slippers' | 'sandals' | 'wellies' | 'barefoot', { sole?: string }>;
  gloves?: boolean | string;
  tights?: boolean | string;
  scarfColor?: string;
  /** Scene units: an adult is about 2.2, a child 1.5. */
  height?: number;
}

/** Options of `createCharacter`; the same fields describe a cast member's appearance. */
export interface CharacterOptions extends PersonOptions {
  kind?: CharacterKind;
  /** Body (a kid's shirt, an animal's coat). */
  color?: string;
  /** Feet and details (a kid's shoes, an animal's collar and scarf). */
  accent?: string;
  headColor?: string;
  /** Arms and legs (a kid's trousers). */
  limbColor?: string;
  /** Robot eye colour. */
  eye?: string;
  ears?: Ears;
  skin?: string;
  /** A person takes a `PersonHairStyle` or an object. */
  hair?: Hair | PersonHairStyle | PersonHair;
  hairColor?: string;
  hat?: Hat;
  hatColor?: string;
  /** Fabric: without colours it uses `color` and `accent`. */
  pattern?: PatternSpec | false;
  tail?: Tail;
  nose?: Nose;
  topper?: Topper;
  body?: 'capsule' | 'box';
  accessories?: readonly Accessory[];
  /** Another individual of the same kind: proportions, face, ears, hair, accessories. Fields you write win. */
  seed?: Seed | false;
  scale?: number;
  /** Width / height of the output, for the outline thickness. Default 16 / 9. */
  aspect?: number;
  belly?: boolean;
  // Animals (dog, cat, animal)
  species?: AnimalSpecies;
  /** How a dog, cat or animal is drawn. In a film the default is `real` beside a person in a realistic world, else `toon`. */
  style?: 'toon' | 'real';
  /** dog or cat with `style: 'real'`; without it the seed picks one. */
  breed?: BeastBreed;
  /** species deer with `style: 'real'`: a stag. */
  antlers?: boolean;
  snout?: Snout;
  markings?: Markings;
  bellyColor?: string;
  markColor?: string;
  earColor?: string;
  pawColor?: string;
  snoutColor?: string;
  tailColor?: string;
  horns?: boolean;
  whiskers?: boolean;
  collar?: boolean;
  /** Face details a seed would pick: `{ gap, size, shape, cheeks, lashes, freckles, brows, square }`. */
  faceStyle?: { gap?: number; size?: number; shape?: 'oval' | 'round' | 'tall' | 'dot'; cheeks?: boolean; lashes?: boolean; freckles?: boolean; brows?: boolean; square?: boolean; [key: string]: unknown };
  /** Proportions a seed would pick: `{ bodyR, bodyH, legLen, armLen, headR, … }`. A person takes a `PersonBuild`. */
  build?: PersonBuild | Record<string, unknown>;
}

/** What a character looks like at one instant. Every field is optional. */
export interface Pose {
  x?: number;
  y?: number;
  z?: number;
  /** Body yaw in radians; 0 faces `+z` (the camera). */
  rotY?: number;
  /** Vertical stretch: above 1 taller and thinner. */
  squash?: number;
  lean?: number;
  tilt?: number;
  headYaw?: number;
  headPitch?: number;
  headTilt?: number;
  armL?: number;
  armR?: number;
  swingL?: number;
  swingR?: number;
  /** `phase` advances π per step (2π per stride for four legs). With `F` (foot travel per step, in character units) the stance foot stays put. */
  walk?: { phase?: number; amount?: number; run?: boolean; gait?: string; F?: number; duty?: number; dir?: number; quadGait?: 'walk' | 'trot' | 'gallop'; lean?: number; bank?: number };
  topper?: number;
  bulb?: number;
  sit?: number;
  /** 0…1: the arms stop swinging with the walk (a prop held or carried in both arms). */
  armLock?: number;
  /** 0…1: the same for one arm (a balloon, an umbrella or a sign is held in the left hand). */
  armLockL?: number;
  armLockR?: number;
  /** 0…1 while the character is saying a line (soft edges). Rigged models without a mouth act their speech with it. */
  talk?: number;
  /** Props: size factor on top of the prop's own `scale` (the fit to a four-legged carrier). */
  scale?: number;
  /** Food props: how much has been eaten, 0…1. */
  eaten?: number;
  visible?: boolean | number;
  /** Seconds, for idle motion. */
  time?: number;
  face?: { mood?: Mood; blink?: number; lookX?: number; lookY?: number; mouth?: number };
  /** A bubble above the head: `k` is its size, 0…1. */
  emote?: { char: string; k: number } | null;
  [key: string]: unknown;
}

/** The interface every character, prop and rigged model shares. */
export interface Performer {
  root: THREE.Group;
  /** Height in scene units. */
  height: number;
  /** Applies a pose. Pure: depends only on the pose. */
  apply(pose: Pose): void;
}

/** Where a four-legged character carries a prop, in world space, read from the pose applied last. */
export interface CarryAnchor { x: number; y: number; z: number; /** The heading a carried prop takes. */ rotY: number; /** The widest prop that fits there. */ size: number }

export interface Character extends Performer {
  kind: CharacterKind;
  /** Four-legged kinds only: the mouth or the back, after `apply`. */
  anchor?(mode?: 'mouth' | 'back'): CarryAnchor;
}

/**
 * The bubble above a head (`!`, `?`, `♥`, `z`…). Adds a sprite to `root` and returns the function that places it:
 * `place(pose.emote, x, height, z)`. Characters and rigged models share it.
 */
export function emoteBubble(root: THREE.Object3D): (emote: { char: string; k: number } | null | undefined, x: number, height: number, z: number) => void;

/**
 * A parametric cartoon character.
 *
 * @example
 * const pip = createCharacter({ kind: 'critter', color: '#ff9ec2' });
 * scene.add(pip.root);
 * pip.apply({ x: 1, rotY: 0.3, armL: 2.4, face: { mood: 'happy', mouth: 0.6 } });
 */
export function createCharacter(options?: CharacterOptions): Character;
/** The options a seed picks for a kind; spread it into `createCharacter`. */
export function variant(kind?: CharacterKind, seed?: Seed): Partial<CharacterOptions>;

export const CHARACTER_KINDS: CharacterKind[];
/** The human behind `kind: 'person'` (`createCharacter({ kind: 'person' })` calls this): a skinned body, a modelled face and hair, all from code. */
export function createPerson(options?: Omit<CharacterOptions, 'kind'> & { quality?: 'draft' }): Character;
/** The person a seed invents (age, face, hair, clothes); `fixed` pins the age or the sex. */
export function personVariant(seed?: Seed, fixed?: { age?: PersonAge; sex?: 'female' | 'male' }): Partial<CharacterOptions>;
export const PERSON_AGES: PersonAge[];
export const PERSON_BUILDS: PersonBuild[];
export const PERSON_STANCES: PersonStance[];
export const PERSON_BEARDS: PersonBeard[];
export const PERSON_AIDS: PersonAid[];
export const PERSON_HAIR: PersonHairStyle[];
/** What a person can wear: `{ top, coat, bottom, dress, shoes, hat, accessories, fabric }`, each a list of names. */
export const PERSON_WEAR: Record<'top' | 'coat' | 'bottom' | 'dress' | 'shoes' | 'hat' | 'accessories' | 'fabric', string[]>;
export const QUAD_KINDS: QuadKind[];
export const ANIMAL_SPECIES: AnimalSpecies[];
/** What animal a cast member is: `'dog'`, `'cat'`, the species of an `animal` (written or picked by its seed), else `null`. */
/** Leg measure of a character: hip-to-foot length, how far the hip shifts with a step, four-legged or not, and its scale. Stride length follows from it. */
export function legOf(spec?: CharacterOptions): { len: number; hip: number; quad: boolean; scale: number };
/** Scale of an animal or a food prop next to a person, by species or kind. */
export const NATURAL_SCALE: Readonly<Record<string, number>>;
/** The natural scale of a cast entry; 1 for kinds that are not in the table. */
export function naturalScale(spec?: CharacterOptions | { kind?: string; species?: string; seed?: Seed | false }): number;
/** True when an animal is drawn sculpted and with fur (`style: 'real'`). */
export function isBeast(spec?: CharacterOptions): boolean;
/** A four-legged body seen from above: distances from its centre along the way it faces, and radii. `null` for two legs. */
export function quadShape(spec?: CharacterOptions): { head: number; nose: number; tail: number; headR: number; bodyR: number } | null;
/** Lit materials instead of flat shading and outline, for a cartoon object in a realistic world. */
export function realistic<T extends THREE.Object3D>(root: T, options?: { fur?: boolean | number }): T;
export interface GroundCircle { x: number; z: number; r: number; name?: string }
/** The circles a seat covers on the ground. */
export function seatCircles(seat: any): GroundCircle[];
/** The circles an actor of a compiled scene covers at a time. */
export function bodyCircles(scene: any, name: string, time: number): GroundCircle[];
/** Moments of 0.3 s or more in which an actor is inside another one, a seat, a prop or a tree. */
export function findClashes(scene: any): { who: string; by: string; t0: number; t1: number; walking: string[] }[];
export function animalSpecies(spec?: CharacterOptions | { kind?: string; species?: string; seed?: Seed | false }): 'dog' | 'cat' | AnimalSpecies | null;

export interface PropOptions {
  kind?: PropKind;
  color?: string;
  accent?: string;
  pattern?: PatternSpec | false;
  scale?: number;
  aspect?: number;
  /** Words on a `sign`; `\n` starts a new line. */
  text?: string;
  /** Colour of the words on a sign. */
  ink?: string;
  /** `bowl`: what is in it. Default `'kibble'`. */
  fill?: 'kibble' | 'water' | 'milk' | 'empty';
  /** `cup`, `bowl`: steam rises from it. */
  hot?: boolean;
  /** `lantern`: the flame burns. */
  lit?: boolean;
  /** `real`: lit materials at the same size, no outline. In a film the default is `real` beside a person in a realistic world, else `toon`. */
  style?: 'toon' | 'real';
}

export const PROP_KINDS: PropKind[];
/** Scene units per metre for a `shape` prop: an adult of 1.7 m is 2.2 units. */
export const SHAPE_METRE: number;
export const FOOD_KINDS: FoodKind[];
/** A stage prop with the same interface as a character. `size` is its width and `grip` the height of its middle, both used to fit it to a carrier. */
export function createProp(options?: PropOptions): Performer & { kind: PropKind; isProp: true; size: number; grip: number };

export interface ModelActorOptions {
  /** A bundled model. Default `'robot'`. */
  model?: ModelPreset | (string & {});
  /** Your own glTF/GLB (a file in `public/`). */
  url?: string;
  /** Which clip plays for `idle`, `walk`, `run` and each action: `{ idle: 'Idle', wave: 'Greeting' }`. */
  clips?: Partial<Record<'idle' | 'walk' | 'run' | ActionName, string>>;
  /** Morph targets for moods: `{ sad: 'Sad' }`. */
  moods?: Partial<Record<Mood, string>>;
  height?: number;
  scale?: number;
  /** A four-legged model: gestures are played with the head, a front paw, hops and the tail, and props are carried in the mouth. */
  quad?: boolean;
}

export const MODEL_PRESETS: Record<ModelPreset, { url: string; height: number; quad?: boolean; clips: Record<string, string>; moods: Record<string, string> }>;
/**
 * A rigged glTF character with the same interface as `createCharacter`. Actions with a clip play it; the others
 * are layered on the playing clip by turning bones (arms, spine, head, tail). `anchor` is where a held prop sits.
 */
/** Weights (0…1) for the face morph targets a model has, by name: ARKit (`jawOpen`…) or Oculus (`viseme_aa`…). `null` when none is known. */
export function faceMorphs(names: readonly string[]): ((pose: Pose) => Record<string, number>) & { mouth: boolean } | null;
export function createModelActor(options?: ModelActorOptions): Promise<Performer & { model: LoadedModel; radius: number; quad: boolean; anchor(mode?: 'hands' | 'mouth' | 'back'): { x: number; y: number; z: number; rotY: number; size: number } | null }>;

// ───────────────────────────────────────── Sets ─────────────────────────────────────────

/** Looks: each is an art direction and also the name of its painted set. */
export type LookName = 'starry-night' | 'great-wave' | 'composition' | 'gold-leaf' | 'water-lilies';
/** Ready-made sets. `world` is generated from a seed; `beach` is a shore. */
export type SetName = 'meadow' | 'night' | 'studio' | LookName | 'world' | 'beach' | WorldName;

export type Weather = 'rain' | 'snow' | 'leaves' | 'petals';
export interface WeatherOptions {
  type: Weather;
  /** Multiplies the number of flakes or drops. Default 1. */
  amount?: number;
  wind?: number;
  color?: string;
  size?: number;
}

/** Decor that `set.place()` and `props` can add. */
export type DecorType = 'tree' | 'rock' | 'mushroom' | 'flower' | 'bush';
export type TimeOfDay = 'day' | 'dusk' | 'night' | 'dawn';
export type Climate = 'grass' | 'teal' | 'sand' | 'snow' | 'autumn' | 'candy' | 'moss' | 'lava' | 'lilac';
/** Tree species of a generated world. */
export type FloraKind = 'round' | 'pine' | 'palm' | 'cypress' | 'cube' | 'birch' | 'bare' | 'shroom' | 'cactus' | 'crystal';
export type Horizon = 'hills' | 'mountains' | 'dunes' | 'mesas' | 'none';
export type FurnitureKind = 'plant' | 'lamp' | 'shelf' | 'sofa' | 'table' | 'blocks' | 'stool';
export type WallArtKind = 'frames' | 'window' | 'clock' | 'bunting' | 'shelfWall' | 'mirror';

export interface FurnishOptions {
  seed?: Seed;
  palette?: PaletteSpec;
  /** Furniture along the back wall, in order. */
  items?: readonly FurnitureKind[];
  /** What hangs on the wall. */
  art?: readonly WallArtKind[];
  /** `false` for a bare floor. */
  rug?: boolean;
  wallZ?: number;
}

/** Options of a generated world (`preset: 'world'` or `'beach'`). */
export interface WorldOptions {
  time?: TimeOfDay;
  climate?: Climate;
  trees?: readonly FloraKind[];
  horizon?: Horizon;
  /** Number of houses. */
  houses?: number;
  /** How densely things are planted. About 0.5…1.3. */
  density?: number;
  palette?: PaletteSpec;
}

export interface SetOptions extends Omit<WorldOptions, 'time'> {
  /** `morning` and `evening` are for `home` and `street`. */
  time?: TimeOfDay | 'morning' | 'evening';
  /** `home` only: which room. Default `'living'`. */
  room?: HomeRoom;
  /** `home` only: how the door stands when the scene starts (default closed). Where a room has two doors (`hallway`), one state per door. */
  door?: 'open' | 'closed' | { front?: 'open' | 'closed'; side?: 'open' | 'closed' };
  /** Default `'meadow'`. */
  preset?: SetName;
  /** Extra decor: `{ type: 'tree', at: [3, -2], scale: 1.4 }`. */
  props?: readonly { type: DecorType; at: GroundPoint; scale?: number }[];
  /** `water-lilies` only: the time of day. */
  light?: 'morning' | 'noon' | 'sunset';
  /** A patterned floor. */
  floor?: PatternSpec;
  /** A patterned back wall and side walls: a room. */
  wall?: PatternSpec;
  /** Infinite backdrop colour (studio). */
  backdrop?: string;
  seed?: Seed;
  /** Fills a room from a seed: `true`, a seed, or `{ seed, items, art, rug }`. */
  furnish?: boolean | Seed | FurnishOptions;
  /** Weather goes on any set. */
  weather?: Weather | WeatherOptions;
  /** Dark grass in the lower corners of a wide shot on the outdoor cartoon sets. Default `true`. */
  foreground?: boolean;
  /** `forest` and `lake`: where in the world `[0, 0]` of the script lies. */
  at?: GroundPoint;
  /** Realistic worlds: a fixed exposure instead of the measured one. */
  exposure?: number;
  /** Realistic worlds: how bright the automatic exposure aims. */
  key?: number;
  /** Realistic worlds: light on the shaded side of the cast. */
  fill?: readonly [color: string, strength: number];
  /** Realistic worlds: keep the cartoon outline and flat shading of the built-in cast. */
  outline?: boolean;
  /** `forest` and `lake`: the tree mix, `'mixed'`, `'broadleaf'` or `'conifer'`. Generated worlds and cartoon sets: a list of tree kinds or colours. */
  trees?: ForestTrees | readonly string[];
  /** `lake`: what lies on the shore. The seed chooses when absent. */
  shore?: LakeShore;
  /** `lake`: birds far away in the sky. */
  birds?: number;
  /** `forest`: a trodden path through the glade; `{ x, z, deg }` places it. */
  path?: boolean | { x?: number; z?: number; deg?: number; phase?: number };
  /** `forest` and `lake`: flowers, mushrooms, fallen logs and stumps, 0…1. */
  flora?: number;
  /** `forest`: moving patches of sunlight through the leaves, 0…1. */
  dapple?: number | ForestDapple;
  /** `forest` and `lake`: `'draft'` renders much faster. Every other option of `createForest` passes through too. */
  quality?: 'high' | 'draft' | 'auto';
  /** Lower-level overrides of the preset: `ground`, `hemi`, `sun`, `rim`, `fog`, `clouds`, `hills`, `style`… */
  [key: string]: unknown;
}

/** A set: a name, or an object with a `preset` and options. */
export type SetSpec = SetName | SetOptions;

export interface StageSet {
  scene: THREE.Scene;
  /** The key light (casts shadows). */
  sun: THREE.DirectionalLight;
  /** Adds a piece of decor on the ground. */
  place(type: DecorType, x: number, z: number, scale?: number): THREE.Group;
  /** Ground height: 0 on a set, the terrain in a world. */
  heightAt(x: number, z: number): number;
  /** The drawing style of a painted set, applied to the characters too. */
  style: DrawingStyle | null;
  /** Moves clouds, fireflies and weather. Pure: depends only on `time` (seconds). */
  update(time: number): void;
}

/** The drawing style (shading steps, outline) of a set preset, or null. */
export function setStyle(set: string | { preset?: string }): object | null;
export const SET_NAMES: SetName[];
/** Falling weather as a mesh for any scene. `update(time)` is pure. */
export function createWeather(spec: Weather | WeatherOptions, options?: { seed?: number }): { type: Weather; mesh: THREE.Object3D; update(time: number): void };

// ── Worlds: places `film()` can play in (docs/api.md → Worlds) ──

export type WorldName = 'forest' | 'lake' | 'home' | 'street';
/** The rooms of `preset: 'home'`. */
export type HomeRoom = 'living' | 'kitchen' | 'bedroom' | 'attic' | 'classroom' | 'cafe' | 'office' | 'bathroom' | 'hallway' | 'shop' | 'library' | 'workshop' | 'hospital' | 'restaurant';
export interface WorldView { /** The ground point the shot looks at, in world space. */ focus: [number, number, number]; shadow: { focus: [number, number, number] }; /** The exposure of the shot. */ exposure?: number }
/** What a `world` function receives. `stage` holds the ground points the actors and cameras use, in script coordinates. */
export interface WorldContext { renderer: THREE.WebGLRenderer; width: number; height: number; aspect: number; stage?: { actors: [number, number][]; cameras: [number, number][] } }
/** A place a film can play in. Only `scene` (or `group`) is required. The result of `createForest` is a world as it is. */
export interface World {
  scene?: THREE.Scene;
  group?: THREE.Object3D;
  /** Ground height; flat when absent. */
  heightAt?(x: number, z: number): number;
  /** Called every frame, after the camera and the actors are placed. Must be a pure function of its arguments. */
  update?(time: number, camera: THREE.PerspectiveCamera, view: WorldView): void;
  /** Where `[0, 0]` of the script lies in the world. */
  origin?: readonly [x: number, z: number];
  /** Length of one script unit in the world (characters are about 2 units tall). Default 1. */
  unit?: number;
  /** Things the camera must stay out of and not hide behind, in world units. */
  obstacles?: readonly (readonly [x: number, z: number, radius?: number, height?: number])[];
  /** Furniture a person can sit on (`home`, `street`). */
  seats?: readonly any[];
  /** Table tops that props rest on. */
  surfaces?: readonly any[];
  /** Height of the water surface: characters walk around ground that lies below it. */
  waterLevel?: number;
  /** A fixed exposure. Without it each shot is metered during setup. */
  exposure?: number;
  /** The brightness the meter aims for. Default 0.15. */
  key?: number;
  /** Light on the shaded side of the cast. */
  fill?: readonly [color: THREE.ColorRepresentation, strength: number];
  /** How bright faces should come out, 0…1; the fill of each shot follows it. */
  face?: number | null;
  /** Keep the cartoon outline and flat shading of the built-in cast. */
  outline?: boolean;
  /** The `uniforms` of a forest: its fog then covers the cast as well. */
  fog?: Record<string, { value: any }>;
  sun?: THREE.DirectionalLight | null;
  weather?: Weather | WeatherOptions;
  near?: number;
  far?: number;
  dispose?(): void;
  [key: string]: any;
}
/** A world made ready for a screenplay. "Local" is script space: `[0, 0]` at the origin, `y = 0` on the ground there. */
export interface PreparedWorld {
  scene: THREE.Scene;
  /** Put your objects here to place them in local units. */
  stage: THREE.Group;
  unit: number;
  origin: readonly [number, number];
  /** Ground height in local units. */
  ground(x: number, z: number): number;
  normal(x: number, z: number, out: THREE.Vector3): THREE.Vector3;
  trunks: { x: number; z: number; r: number; h: number }[];
  exposure: number | null;
  setExposure(value: number): void;
  toWorld(point: THREE.Vector3): THREE.Vector3;
  toLocal(point: THREE.Vector3): THREE.Vector3;
  [key: string]: any;
}
export const WORLD_NAMES: WorldName[];
export const WORLD_TIMES: TimeOfDay[];
/** A word as a small number seed; numbers pass unchanged. */
export function worldSeed(seed?: Seed): number;
/** A door that opens, as the `door` action sees it: its middle on the wall, the direction along the wall (`t`) and into the room (`n`), and the hinge side. */
export interface DoorPlace { kind?: 'fridge'; name: 'front' | 'side' | 'fridge'; side: 'back' | 'front' | 'left' | 'right'; x: number; z: number; ry: number; t: [number, number]; n: [number, number]; w: number; h: number; s: 1 | -1; front: boolean }
/** The doors of a set that open (only `home` rooms have them), placed for the smallest room; the built world has the exact places in `doors`. */
export function worldDoors(set: unknown): DoorPlace[];
/** The `home` rooms that have a door. */
export function doorRooms(): string[];
/** The fridge of a set, for `["open", "fridge"]` (only the `kitchen` of `home` has one): the middle of its door front, in the form of a door. */
export function worldFridges(set: unknown): DoorPlace[];
/** The waterline of a `lake` set: (x, z) → the z of the first shoreline from z towards the lake (−z); `null` for any other set. */
export function worldShore(set: unknown): ((x: number, z: number) => number | null) | null;
/** The `home` rooms that have a fridge. */
export function fridgeRooms(): string[];
/** A ready-made world: `'forest'`, `'lake'`, `'home'`, `'street'` or `{ preset, seed, time, … }`. */
export function createWorld(spec: WorldName | (SetOptions & { preset: WorldName }), ctx: WorldContext): World;
/** Completes a world for a screenplay: script space, exposure, light and fog on the cast. `film()` calls it. */
export function prepareWorld(world: World, ctx: WorldContext): PreparedWorld;
/** How blocked a camera position is by trunks and terrain; 0 is clear. Pure, in local units. */
export function viewCost(world: Pick<PreparedWorld, 'trunks' | 'ground'>, eye: { x: number; y: number; z: number }, targets: readonly { x: number; y: number; z: number; h: number; r: number }[]): number;
/**
 * A dressed set.
 *
 * @example
 * const set = createSet({ preset: 'meadow', weather: 'petals' }, { aspect: width / height });
 * set.scene.add(pip.root);
 * set.update(time);
 */
export function createSet(spec?: SetSpec, options?: { aspect?: number; seed?: number }): StageSet;

export const FURNITURE_KINDS: FurnitureKind[];
export const WALLART_KINDS: WallArtKind[];
export const FLORA_KINDS: FloraKind[];
/** Furnishes a room from a seed: furniture along the back wall, things on the wall, a rug. `decor` is the group they are added to. */
export function furnish(target: { decor: THREE.Object3D; scene: THREE.Scene }, options?: FurnishOptions): void;
/** A generated outdoor world as a set preset. `createSet({ preset: 'world', seed })` uses it. */
export function worldPreset(seed?: Seed, options?: WorldOptions & { cover?: readonly string[]; sea?: boolean; [key: string]: unknown }): Record<string, unknown>;

/** An art direction: painterly pass, post-processing, fonts and title colours. */
export interface Look {
  set: SetName;
  paint: PaintOptions;
  fx: Partial<StageFx> & { tone?: 'neutral' };
  fonts: [family: string, url: string, descriptors: FontFaceDescriptors][];
  title: { font: string; color: string; ink: string; spacing?: number; [key: string]: unknown };
  sub: { font: string; color: string; ink: string; [key: string]: unknown };
  subtitle: SubtitleStyle;
  [key: string]: unknown;
}

export const LOOKS: Record<LookName, Look>;
export const LOOK_NAMES: LookName[];

// ───────────────────────────────────────── Sound ─────────────────────────────────────────

/** Styles of the generated score. */
export type MusicStyle = 'playful' | 'gentle' | 'upbeat' | 'sad' | 'tense' | 'cinematic' | 'lofi' | 'corporate' | 'electronic';
/** Animal sounds: the `sound` action, the actions of the same name, and `sfx` on a step. */
export type CryName = 'bark' | 'oink' | 'squeak' | 'chirp' | 'meow' | 'moo' | 'baa' | 'purr' | 'growl';

/** Instruments and sound effects on an (offline) audio context. Times are in seconds; `midi` is a MIDI note number. */
export interface Band {
  ctx: BaseAudioContext;
  /** The band's seeded random number generator. */
  rng: () => number;
  buses: { master: GainNode; music: GainNode; drums: GainNode; voice: GainNode; sfx: GainNode; musicLevel: GainNode; reverb: GainNode;
    /** The generated score with its reverb, before music from files joins it. */
    score: GainNode;
    /** Synthesized speech: levelled to sound as loud as a recording. */
    synth: GainNode };
  marimba(time: number, midi: number, velocity?: number): void;
  bell(time: number, midi: number, velocity?: number): void;
  pizz(time: number, midi: number, velocity?: number): void;
  bass(time: number, midi: number, duration: number): void;
  pad(time: number, notes: readonly number[], duration: number, level?: number, bright?: number): void;
  lead(time: number, midi: number, duration: number, velocity?: number): void;
  kick(time: number, velocity?: number): void;
  hat(time: number, velocity?: number, open?: boolean): void;
  clap(time: number, velocity?: number): void;
  snare(time: number, velocity?: number): void;
  sfx: {
    step(time: number, velocity?: number): void;
    boing(time: number, f0?: number, f1?: number, duration?: number): void;
    thud(time: number, velocity?: number): void;
    pop(time: number, frequency?: number, velocity?: number): void;
    whoosh(t0: number, t1: number, level?: number, f0?: number, f1?: number): void;
    slide(t0: number, t1: number, f0: number, f1: number, level?: number): void;
    impact(time: number, level?: number): void;
    /** Hands clapping (the drum clap is `band.clap`). */
    clap(time: number, velocity?: number): void;
    sparkle(time: number, count?: number, span?: number): void;
    bark(time: number, pitch?: number, velocity?: number): void;
    meow(time: number, pitch?: number, velocity?: number, duration?: number): void;
    purr(time: number, duration?: number, pitch?: number, velocity?: number): void;
    growl(time: number, duration?: number, pitch?: number, velocity?: number): void;
    moo(time: number, pitch?: number, velocity?: number, duration?: number): void;
    oink(time: number, pitch?: number, velocity?: number): void;
    squeak(time: number, pitch?: number, velocity?: number): void;
    baa(time: number, pitch?: number, velocity?: number, duration?: number): void;
    chirp(time: number, pitch?: number, velocity?: number): void;
    /** One chew. */
    munch(time: number, velocity?: number): void;
    /** A door opens: the handle clicks and the hinge creaks. */
    door(time: number, velocity?: number): void;
    /** A door falls shut. */
    shut(time: number, velocity?: number): void;
    /** A fridge opens: the seal lets go and the motor hums for a moment. */
    fridge(time: number, velocity?: number): void;
  };
  /** Turns the music down to `to` over the given `[start, end]` ranges, so dialogue stays in front. A third item, the speaker's `{ pitch }`, ducks deeper and lower in the spectrum for a low voice. */
  duckMusic(ranges: readonly (readonly [number, number] | readonly [number, number, { pitch?: number; formant?: number }?])[], to?: number): void;
  /** Turns the effects down while somebody speaks. `impact` is left alone. */
  duckSfx(ranges: readonly (readonly [number, number])[], to?: number): void;
  /** Plays an effect by name, or a decoded file. */
  play(effect: SfxName | AudioBuffer, time: number, options?: { gain?: number; len?: number; pitch?: number; hi?: boolean }): void;
}

/**
 * A small synthesized band: instruments, drums and sound effects with a mix bus each.
 *
 * @example
 * audio(ctx, { duration }) {
 *   const band = createBand(ctx);
 *   autoScore(band, { style: 'playful', bpm: 112, duration });
 *   band.sfx.impact(2.5);
 * }
 */
export function createBand(ctx: BaseAudioContext, options?: { seed?: number; reverb?: number }): Band;
export const MUSIC_STYLES: MusicStyle[];
/**
 * Generated background music for the length of the film. `sections` changes the style on the way
 * (`{ at: seconds, style }`, snapped to the nearest bar); `style: false` leaves a section silent.
 */
export function autoScore(band: Band, options: { style?: MusicStyle; bpm?: number; duration: number; level?: number; sections?: readonly { at: number; style: MusicStyle | false }[] | null }): void;

// ───────────────────────────────────────── Screenplay ─────────────────────────────────────────

/** Every action a cast member can take. */
export type ActionName =
  | 'say' | 'walk' | 'run' | 'look' | 'mood' | 'jump' | 'hop' | 'wave' | 'nod' | 'shake' | 'bow' | 'spin' | 'cheer' | 'surprise'
  | 'sad' | 'dance' | 'emote' | 'show' | 'hide' | 'hold' | 'carry' | 'give' | 'take' | 'pick' | 'put' | 'drop' | 'throw' | 'sit' | 'stand' | 'point' | 'hug' | 'sleep'
  | 'pause' | 'clap' | 'laugh' | 'think' | 'shrug' | 'fall' | 'shiver' | 'facepalm' | 'eat' | 'whisper' | 'yawn' | 'stretch' | 'drink' | 'sound' | 'door' | 'open' | 'close' | 'follow' | 'pat' | CryName;

/** What `door` does. `enter` and `exit` leave the door as they found it. */
export type DoorVerb = 'open' | 'close' | 'enter' | 'exit';

/** How a character walks or runs. Without one the mood picks: happy is `bouncy`, sad is `shuffle`. */
export type GaitName = 'bouncy' | 'skip' | 'shuffle' | 'tired' | 'sneak' | 'march' | 'stomp';

/** Actions that can be written as a bare name: `pip: 'wave'`. */
export type SimpleAction = Exclude<ActionName, 'say' | 'whisper' | 'walk' | 'run' | 'mood' | 'emote' | 'hold' | 'carry' | 'give' | 'take' | 'pick' | 'put' | 'drop' | 'throw' | 'hug' | 'door' | 'open' | 'close' | 'follow' | 'pat'>;

/** What `look`, `point` and `then` can aim at: a cast member or prop, the camera, a point on the ground, or an angle in radians. */
export type LookTarget<C extends string = string> = C | 'camera' | GroundPoint | number;

/** A spoken line with its addressee. Without `to` the listener is the previous or next speaker, else the nearest character, else the camera. */
export interface Line<C extends string = string> extends TakeOptions {
  text: string;
  to?: C | 'camera' | number;
  /** `true` turns the whole body to the listener, `false` only the head. By default the body turns nearly all the way. */
  face?: boolean;
}

/**
 * What a character does in a step: a bare name, `[name, argument]`, or a list of those (see `ActionList`).
 *
 * @example
 * { pip: ['say', 'Hello!'], bolt: ['look', 'pip'] }
 * { pip: ['walk', { to: [-0.4, 0], then: 'bolt' }] }
 * { pip: 'cheer' }
 */
export type Action<C extends string = string> = OneAction<C> | ActionList<C>;

/**
 * Several actions of one character in one step: any of `look`, `mood`, `show`, `hide`, plus at most one timed action.
 *
 * @example
 * { pip: [['mood', 'sad'], ['say', 'Oh no.']] }
 */
export type ActionList<C extends string = string> = ReadonlyArray<OneAction<C>>;

/** A bare name or `[name, argument]`. */
export type OneAction<C extends string = string> =
  | SimpleAction
  /** Synthesized voice, lip sync and a subtitle; the step waits for the line to finish. Keep lines under about 8 words. */
  | readonly ['say', string | Line<C>]
  /** A line said quietly: the speaker leans in with a hand by the mouth. Same timing as `say`. */
  | readonly ['whisper', string | Line<C>]
  /** Footsteps land where the feet do; afterwards the actor turns to the camera, or to `then`. `gait` picks the manner. */
  | readonly ['walk' | 'run', { to: GroundPoint; for?: number; then?: LookTarget<C>; gait?: GaitName }]
  | readonly ['look', LookTarget<C>?]
  | readonly ['point', LookTarget<C>?]
  /** Stays until changed. */
  | readonly ['mood', Mood | { mood: Mood; amount?: number }]
  /** Height (optional). */
  | readonly ['jump' | 'hop', number?]
  | readonly ['fall', ('left' | 'right' | 'back')?]
  /** A bubble above the head: `'!'`, `'?'`, `'♥'`, `'♪'`… */
  | readonly ['emote', string]
  /** A `person` sits on a seat that fits the set; name one, or a `gift` from the cast, to choose. Lasts until `stand`. */
  | readonly ['sit', SeatName | C | { on: SeatName | C }]
  /** Both actors turn and hug. */
  | readonly ['hug', C]
  /** From this step on the actor walks along whenever the leader walks, beside or behind them, until it gets an action of its own (a line, a mood, a look or a sound keeps it). */
  | readonly ['follow', C | { who: C; side?: 'left' | 'right' | 'behind'; gap?: number }]
  /** A person or a two-legged character steps within reach and strokes the head of an animal or a child (the shoulder of somebody their own height). `for`: seconds of stroking. */
  | readonly ['pat', C | { who: C; for?: number }]
  /** `hold`: the prop glides into the actor's hands. `drop`: it is put on the ground beside them. */
  | readonly ['hold' | 'carry' | 'drop' | 'take' | 'pick' | 'put', C]
  | readonly ['pick', { prop: C }]
  | readonly ['take', { prop: C; from?: C }]
  | readonly ['put', { prop: C; at?: readonly [number, number] }]
  | readonly ['give', { prop: C; to: C }]
  | readonly ['throw', { prop: C; to: C; arc?: number }]
  /** A door of a `home` room: `open` and `close` walk to the handle and swing it with the hand on it (an animal cannot), `exit` walks out through it, `enter` comes in from outside. `which` picks one where a room has two (`hallway`). */
  | readonly ['door', DoorVerb | { do: DoorVerb; which?: 'front' | 'side' }]
  /** Walks to the fridge of the `kitchen` (`home` set), takes the handle and pulls the door open, or pushes it shut (an animal cannot). It stays open until a `close`. */
  | readonly ['open' | 'close', 'fridge']
  /** Chews what they hold (or grazes). `finish: true` makes the held prop disappear at the end. */
  | readonly ['eat', { for?: number; finish?: boolean }?]
  /** Drinks. An animal walks to the named bowl (or the nearest one), laps and licks its lips. A two-legged character sips from the cup it holds; `finish: true` empties it. */
  | readonly ['drink', (string | { prop?: string; for?: number; finish?: boolean })?]
  /** The animal's own sound (a dog barks, a cow moos), or a named one. A number is how many times (1…12). */
  | readonly ['sound', (CryName | number | { name?: CryName; times?: number; pitch?: number; for?: number })?]
  /** A sound by name: `'bark'`, `['meow', 2]`, `['purr', { for: 3 }]`. */
  | readonly [CryName, (number | { times?: number; pitch?: number; for?: number })?]
  /** Any action without a required argument, optionally with its length in seconds: `['dance', { for: 4 }]`. */
  | readonly [SimpleAction, { for?: number }?];

/** Camera set-ups. */
export type ShotType = 'wide' | 'high' | 'two' | 'full' | 'medium' | 'close' | 'low' | 'over' | 'track';

/** `'type'` or `'type:actor,actor'`: `'wide'`, `'close:pip'`, `'two:bolt,balloon'`, `'over:listener,speaker'`. */
export type ShotString = ShotType | `${ShotType}:${string}`;

/** A shot with manual control. */
export interface ShotOptions<C extends string = string> {
  /** Default `'full'`. */
  type?: ShotType;
  /** Who is in frame. */
  on?: C | readonly C[];
  /** Azimuth in degrees. */
  az?: number;
  /** Elevation in degrees. */
  elev?: number;
  fov?: number;
  /** Scales the camera distance: above 1 pulls back, below 1 pushes in. */
  zoom?: number;
  /** How far the camera moves in during the shot. Default 0.045; 0.2 is a noticeable dolly, 0 is locked off. */
  push?: number;
  /** Swings the camera around the subject by this many degrees. */
  orbit?: number;
  /** `'left'` flips an `over` shot to the other shoulder. */
  side?: 'left' | 'right';
  /** Who is sharp. Two names move the focus from the first to the second during the shot (a rack focus). Turns depth of field on for this shot unless `dof` is `false`. */
  focus?: C | readonly [C] | readonly [C, C];
  /** Second of the shot at which the focus starts to move. Default: just before the second character's first line, otherwise the middle of the shot. */
  focusAt?: number;
  /** `track` shots: room in front of the walker, as a fraction of half the frame. Default 0.2. */
  lead?: number;
  /** Room around a group, in scene units. */
  pad?: number;
  fill?: number;
  [key: string]: unknown;
}

export type Shot<C extends string = string> = ShotString | ShotOptions<C>;
export type TransitionName = 'fade' | 'zoom' | 'glitch' | 'whip';
/** Sound effects for `"sfx"` on a step. */
export type SfxName = 'sparkle' | 'pop' | 'impact' | 'whoosh' | 'thud' | 'boing' | 'step' | 'clap' | 'slide' | 'munch' | 'door' | 'shut' | 'fridge' | CryName;

/** The keys of a step that are not cast members. */
export type StepKey = 'shot' | 'via' | 'title' | 'sub' | 'for' | 'gap' | 'sfx' | 'mark' | 'note' | 'shake' | 'narrate' | 'card';

/** A full-screen card that covers the set: a chapter break, "Meanwhile…". */
export interface Card {
  title?: string;
  sub?: string;
  /** Background colour. */
  color?: string;
  /** Text colour. */
  ink?: string;
  /** Length in seconds. Default: the step's `for`, else 2.6. */
  for?: number;
}

/** What a single line may add to its text. */
export interface TakeOptions {
  /** A stable name for the line; its recording is found by it even after the text is edited. */
  id?: string;
  /** Semitones, −12…12. */
  pitch?: number;
  /** Speed, 0.5…2; the line gets shorter or longer with it. */
  tempo?: number;
  /** Volume factor. Default 1. */
  gain?: number;
}
/** How the recordings of a voice are processed. `{ pitch: 4 }` makes a child out of an adult. */
export type RecordingOptions = Omit<TakeOptions, 'id'>;
/** A sound effect: a built-in one or a file in `films/sfx/`. */
export interface SfxOptions {
  type?: SfxName;
  file?: string;
  /** Volume factor. Default 1. */
  gain?: number;
  /** Seconds after the moment; negative is before it. */
  delay?: number;
}
/** An effect placed in time: `at` is the `mark` of a step, or seconds. */
export interface SfxCue extends SfxOptions {
  at: string | number;
}
/** Music between two moments (`mark` names or seconds). A later cue covers the earlier ones while it lasts. */
export interface MusicCue extends Omit<FilmMusicOptions, 'style'> {
  style?: MusicStyle | false;
  from?: string | number;
  to?: string | number;
  /** Seconds. Default 0.8. */
  fadeIn?: number;
  fadeOut?: number;
}

/** The unseen narrator's voice and subtitle. */
export interface Narrator {
  pitch?: number;
  rate?: number;
  wave?: OscillatorType;
  gain?: number;
  spread?: number;
  formant?: number;
  /** Speaker tag in the subtitles; none by default. */
  label?: string;
  labelColor?: string;
  /** Colour of the subtitle text. */
  color?: string;
  /** Level of a recorded voice. */
  level?: number;
  /** An ElevenLabs voice name or id, for `vithree voice`. */
  eleven?: string;
  /** A macOS voice name, for `vithree voice --provider say`. */
  say?: string;
  recording?: RecordingOptions;
}

export interface StepOptions<C extends string = string> {
  /** Cut to a new camera set-up at the start of the step. */
  shot?: Shot<C>;
  /** Transition into that shot. */
  via?: TransitionName;
  /** A title card over the picture for the length of the step. Use a `wide` shot under it. */
  title?: string;
  sub?: string;
  /** Force the step's length, in seconds. Without it a step lasts as long as its longest action. */
  for?: number;
  /** Extra pause after the step, in seconds. */
  gap?: number;
  /** A sound effect at the start of the step, or several. */
  sfx?: SfxName | SfxOptions | readonly (SfxName | SfxOptions)[];
  /** Names this moment: music and sfx cues point at it, and `audio(band, { marks })` receives its time. */
  mark?: string;
  /** A note to yourself; ignored. */
  note?: string;
  /** Shake the camera: `true` or a strength (0.5 gentle, 2 violent). Pair it with `sfx: 'impact'`. */
  shake?: boolean | number;
  /** A line from the narrator: an unseen voice nobody turns to, with an italic subtitle. */
  narrate?: string | ({ text: string } & TakeOptions);
  /** A full-screen card: its title, or `{ title, sub, color, ink, for }`. */
  card?: string | Card;
}

/**
 * One step of a script: options plus one action per cast member. Everything in a step starts at the same moment.
 *
 * With the cast known (`Step<'pip' | 'bolt'>`, or inside `film({ … })`), other keys are errors.
 *
 * @example
 * { shot: 'close:pip', pip: ['say', 'Hello!'], bolt: ['look', 'pip'] }
 */
export type Step<C extends string = string> = StepOptions<C> &
  (string extends C
    ? { [actor: string]: Action<string> | StepOptions<string>[keyof StepOptions] }
    : { [K in C]?: Action<C> });

/** How a character speaks. */
export interface Voice {
  /** Base frequency in Hz. Default 460 (250 for robots). */
  pitch?: number;
  /** Letters per second. Default 12. */
  rate?: number;
  wave?: OscillatorType;
  gain?: number;
  /** Level of a recorded voice. Default 1. */
  level?: number;
  /** An ElevenLabs voice name or id, for `vithree voice`. */
  eleven?: string;
  /** A macOS voice name, for `vithree voice --provider say`. */
  say?: string;
  recording?: RecordingOptions;
}

/** Where a cast member stands and how they start. A scene's `cast` can override these. */
export interface Blocking<C extends string = string> {
  /** `[x, z]` on the ground. For one prop in a `kitchen` also `'fridge'`: on its free shelf, to `pick` once the fridge is open. */
  at?: GroundPoint | 'fridge';
  /** Radians; 0 faces the camera. */
  facing?: number;
  mood?: Mood;
  /** Start off-stage; reveal with `'show'`. */
  hidden?: boolean;
  /** A prop that starts in someone's hands. */
  heldBy?: C | null;
}

/** What an `actor` factory receives. */
export interface ActorContext { renderer: THREE.WebGLRenderer; width: number; height: number; aspect: number; name: string; spec: CastMember }
/** Your own character. `apply` must be a pure function of the pose. */
export interface Actor {
  root: THREE.Object3D;
  /** Height in scene units (kit characters are about 2). */
  height: number;
  apply(pose: Pose): void;
  /** Half the width, for framing. Measured from the meshes when absent. */
  radius?: number;
  /** Four-legged: props are carried in the mouth or on the back. */
  quad?: boolean;
  /** Where a held prop sits, in world space, read from the pose applied last. Without it props float at chest height. */
  anchor?(mode?: 'hands' | 'mouth' | 'back'): CarryAnchor | null;
}

/** One member of the cast: a character, a rigged model or a prop. */
export interface CastMember<C extends string = string> extends Omit<CharacterOptions, 'kind' | 'aspect'>, Blocking<C> {
  /** Default `'robot'`. */
  kind?: CastKind;
  /** Speaker tag in the subtitles. Defaults to the name in capitals. */
  label?: string;
  labelColor?: string;
  voice?: Voice;
  /** `kind: 'model'`: a bundled model. */
  model?: ModelPreset | (string & {});
  /** `kind: 'model'`: your own glTF/GLB (a file in `public/`). */
  url?: string;
  /** `kind: 'model'`: which clip plays for `idle`, `walk`, `run` and each action. */
  clips?: Partial<Record<'idle' | 'walk' | 'run' | ActionName, string>>;
  /** `kind: 'model'`: morph targets for moods. */
  moods?: Partial<Record<Mood, string>>;
  /** JavaScript only: your own character. Called once per scene; see docs/screenplay.md → Your own character. */
  actor?(ctx: ActorContext): Actor | Promise<Actor>;
  /** `kind: 'model'` or `'cutout'`: height in scene units. */
  height?: number;
  /** `kind: 'shape'`: a Sculta script that builds the prop (metres; 1 m is 1.3 scene units), or a `.sculta` file in `films/assets/`. Needs `sculta-3d` installed. */
  shape?: string;
  /** `kind: 'cutout'`: a picture with a transparent background in `films/assets/`; with `grid` a sprite sheet. */
  image?: string;
  /** `kind: 'cutout'`: a WebM (VP9) with alpha in `films/assets/`, instead of `image`. */
  video?: string;
  /** `kind: 'cutout'`: the sprite sheet in `image` as [columns, rows]. */
  grid?: readonly [columns: number, rows: number];
  /** `kind: 'cutout'`: pictures for standing, speaking and walking. */
  frames?: CutoutFrames;
  /** `kind: 'cutout'`: which way the drawing looks. Default `'right'`; `'front'` is never mirrored. */
  faces?: CutoutFacing;
  /** `kind: 'cutout'`: speed of the idle frames (default 8), or the frame rate of the video (default 30). */
  fps?: number;
  /** `kind: 'cutout'`: playback speed of the video. Default 1. */
  speed?: number;
  /** `kind: 'cutout'`: how much of its own colour shows whatever the light, 0…1. Default 0.22. */
  glow?: number;
  /** `kind: 'cutout'`: where the face is, as a fraction of the height. Default 0.84. */
  headAt?: number;
  /** `kind: 'cutout'`: `false` removes the shadows, a number scales the soft one under the feet. */
  shadow?: boolean | number;
  /** `kind: 'sign'`: the words on it. */
  text?: string;
  /** `kind: 'sign'`: colour of the words. */
  ink?: string;
}

/** A flat figure made of pictures or a transparent video, with the same interface as `createCharacter`. The cast makes these from `kind: 'cutout'`. */
export function createCutout(spec: Pick<CastMember, 'image' | 'video' | 'grid' | 'frames' | 'faces' | 'fps' | 'speed' | 'glow' | 'headAt' | 'shadow' | 'height' | 'scale'>, options?: { name?: string; /** The light that casts shadows. */ sun?: THREE.DirectionalLight | null; /** A soft shadow under the feet. Default true. */ contact?: boolean }): Promise<Actor & { clips: Record<string, number>; prepare: ((time: number) => Promise<void>) | null }>;
/** Throws a readable error when the options of a `cutout` are wrong. */
export function checkCutout(spec: object, name: string): void;
export const CUTOUT_FACES: CutoutFacing[];

export interface FilmMusicOptions {
  style?: MusicStyle;
  bpm?: number;
  level?: number;
  /** A track in `films/music/`. It loops, fades out at the end and ducks under dialogue. */
  file?: string;
  /** Where in the track the film starts, in seconds. */
  offset?: number;
  /** Music level under dialogue, 0…1. Default 0.4. */
  duck?: number;
}

/** One location of a film with several. The cast is shared. */
export interface FilmScene<C extends string = string> {
  set?: SetSpec;
  /** Transition into the scene. Default `'fade'`. */
  via?: TransitionName;
  /** JavaScript only: this scene plays in your own world. */
  world?(ctx: WorldContext): World | Promise<World>;
  /** Where everyone starts in this scene; `false`: not in this scene. */
  cast?: { [K in C]?: false | (Blocking<C> & Partial<CastMember<C>>) };
  script: readonly Step<C>[];
  design?: DesignSpec;
  /** The style of the generated score in this scene; `false` is silence. Not with music from a file. */
  music?: MusicStyle | false | { style: MusicStyle };
  /** Seconds before the first step. */
  lead?: number;
  /** Seconds after the last step. */
  tail?: number;
  /** Who chooses this scene's shots. Default: the film's `camera`. */
  camera?: 'auto' | 'manual';
}

/** Passed to a film's `setup` hook, once per scene. */
export interface FilmSetupContext {
  scene: THREE.Scene;
  /** In a world, `scene` is the world's scene and `stage` a group in script units on it. */
  set: StageSet & { stage?: THREE.Group; world?: World };
  /** The scene's characters and props by cast name. */
  chars: Record<string, Performer>;
  renderer: THREE.WebGLRenderer;
  screenplay: Timeline;
  /** Scene number, from 0. */
  index: number;
}

/**
 * A film as data: a cast, a set and a script. This is also the shape of `films/<id>.json`
 * (see docs/screenplay.md and docs/screenplay.schema.json).
 *
 * @example
 * // annotate with the JSDoc tag: @type {import('vithree/kit').Screenplay}
 * const spec = {
 *   set: 'meadow',
 *   cast: { pip: { kind: 'critter', at: [-3, 0] }, bolt: { kind: 'robot', at: [1.2, 0] } },
 *   script: [
 *     { shot: 'wide', title: 'HELLO', for: 2 },
 *     { shot: 'two', pip: ['say', 'Hi Bolt!'] },
 *   ],
 * };
 */
export interface Screenplay<C extends string = string> {
  /** JSON files only: `"../docs/screenplay.schema.json"` gives completion in editors. Ignored by `film()`. */
  $schema?: string;
  /** Name of the film. For `films/<id>.json` the file name is the id. */
  id?: string;
  /** `[width, height]`. Default `[1920, 1080]`; `[1080, 1920]` for vertical. Shots re-frame themselves. */
  size?: readonly [width: number, height: number];
  /** JSON files only: one film per format (`my-film`, `my-film-reel`, …), each framed for its shape. Not together with `size`. */
  formats?: readonly FormatName[];
  /** Default 30. */
  fps?: number;
  /** Default `'meadow'` (`'studio'` with a `design`). */
  set?: SetSpec;
  /** Default `'playful'`; `false` is silence. */
  music?: MusicStyle | false | FilmMusicOptions | readonly (MusicStyle | false | MusicCue)[];
  /** Effects placed by step marks or seconds. */
  sfx?: readonly SfxCue[];
  /** Default true. An object restyles them. */
  subtitles?: boolean | SubtitleLook;
  /** Leaves the set out: the cast keeps its light and its shadows, the rest is see-through (webm, or ProRes 4444 with `--as mov`). */
  background?: 'transparent';
  /** Brightness: `'auto'`, a fixed gain, or a tuned auto exposure. Titles and subtitles keep their colours. */
  exposure?: Exposure;
  /** Rendering skills: `'auto'`, `'all'`, a list, or `{ skill: options }` (docs/skills.md). */
  skills?: SkillsSpec;
  cast: { [K in C]: CastMember<Fixed<C>> };
  /** The steps, played one after another. Use `scenes` instead for several locations. */
  script?: readonly Step<Fixed<C>>[];
  /** Several locations; replaces `set` and `script`. */
  scenes?: readonly FilmScene<Fixed<C>>[];
  /** Switches the whole art direction: set, line, brushwork, type. */
  look?: LookName;
  /** Soft backgrounds in `close`, `medium` and `over` shots. A number scales the blur. */
  dof?: boolean | number;
  /** Who chooses the shots: `'auto'` (default when no step has a `shot`) or `'manual'`. */
  camera?: 'auto' | 'manual';
  /** `false` turns the automatic gaze off. */
  gaze?: boolean;
  /** Any word or number: its own palette, room or world, typeface and cast outfits. */
  design?: DesignSpec;
  typeface?: TypefaceSpec;
  /** `false`: synthesized voices even if recordings exist. A film id: use that film's recordings. */
  voices?: false | string;
  /** Level of the sound effects. Default 0.5. */
  sfxLevel?: number;
  /** Normalisation target of the soundtrack. Default 0.7. */
  peak?: number;
  /** Seconds before the first step. Default 0.3. */
  lead?: number;
  /** Seconds after the last step. Default 1.2. */
  tail?: number;
  /** `false` removes the soft band behind titles. */
  /** The colour of the finished picture: a named grade, `false` for `'natural'`, or factors where 1 changes nothing. Default `'rich'` (`'natural'` with a `look`). */
  grade?: 'natural' | 'soft' | 'rich' | 'vivid' | false | { saturation?: number; contrast?: number };
  titleScrim?: boolean;
  /** The voice of `narrate` steps. */
  narrator?: Narrator;
  /** JavaScript only: plays the film in your own world instead of a set. A scene can have its own. */
  world?(ctx: WorldContext): World | Promise<World>;
  /** JavaScript only: add your own three.js objects to each scene. `update(t)` must be a pure function of time. */
  setup?(ctx: FilmSetupContext): void | { update?(time: number): void } | Promise<void | { update?(time: number): void }>;
  /** JavaScript only: add your own sounds. `marks` holds the time of every step with `mark`. */
  audio?(band: Band, info: { scenes: Timeline[]; marks: Record<string, number>; duration: number }): void;
}

/** The compiled form of one actor: pure data that `poseOf` reads. */
export interface TimelineActor {
  name: string;
  spec: CastMember;
  start: [number, number];
  isProp: boolean;
  lines: SpokenLine[];
  moves: { t0: number; t1: number; from: [number, number]; to: [number, number]; dist: number; run: boolean }[];
  acts: { t0: number; t1: number; type: string; arg?: unknown }[];
  moods: [time: number, mood: Mood][];
  gaze?: { t: number; to: string | null }[];
  [key: string]: unknown;
}

/** One step on the timeline. Times are in seconds. */
export interface TimelineStep {
  /** Step number, from 1. */
  index: number;
  t: number;
  t1: number;
  /** A one-line summary. */
  label: string;
  shot: string | null;
}

/** A compiled script: who does what, when. */
export interface Timeline {
  actors: Record<string, TimelineActor>;
  names: string[];
  shots: { t: number; t1: number; spec: Shot; via: TransitionName | null }[];
  titles: { t: number; text: string; sub: string | null; dur: number }[];
  subtitles: { t0: number; t1: number; text: string; speaker: string; color: string }[];
  sfx: { t: number; type: string; len?: number; hi?: number }[];
  marks: Record<string, number>;
  steps: TimelineStep[];
  shakes: { t: number; amp: number }[];
  narration: SpokenLine[];
  cards: { t: number; dur: number; title: string; sub: string | null; color: string | null; ink: string | null }[];
  start: number;
  end: number;
  duration: number;
  [key: string]: unknown;
}

/**
 * Compiles a single-scene screenplay (`cast` and `script`) into a timeline without rendering anything.
 * Mistakes throw with the step they are in: `Screenplay, step 4: unknown action "fly" for pip (known: …)`.
 */
export function compileScript(spec: { cast: Record<string, CastMember>; script: readonly Step[]; camera?: 'auto' | 'manual'; gaze?: boolean; narrator?: Narrator; start?: number; lead?: number; tail?: number; [key: string]: unknown }): Timeline;

/** Tuning of the automatic gaze. Angles in radians, times in seconds. */
export const GAZE: { head: number; neck: number; aside: number; cheat: number; in: number; out: number; delay: number; hold: number; bridge: number; link: number; reach: number };
/** Splits a gaze direction between body and head: the head turns up to `limit`, the body takes the rest. */
export function splitGaze(target: number, base: number, options?: { limit?: number; body?: number }): { yaw: number; head: number };
/** Who a line is said to: explicit `to`, the previous speaker, the next speaker, the nearest character, else `'camera'`. */
export function pickAddressee(talks: readonly { who: string; t0: number; t1: number; to?: string | null }[], index: number, actors: Record<string, TimelineActor>, options?: { link?: number; reach?: number }): string;
/** An actor's pose at time `t`. Pure. `camera` is the camera position on that frame, for lines said to the camera. */
/**
 * The nearest camera distance, and the sideways shift of the look-at point, that fit a group in the frame horizontally.
 * `subjects` are ground positions with a height and a half-width; `T` is tan(half the vertical field of view) × aspect × margin.
 * A group that already fits at `dist` comes back unchanged (`shift` 0).
 */
export function fitGroup(subjects: { x: number; z: number; h: number; r: number }[], cx: number, cy: number, cz: number, az: number, el: number, dist: number, T: number): { dist: number; shift: number };
export function poseOf(timeline: Timeline, name: string, t: number, bpm?: number, camera?: { x: number; y: number; z: number }): Pose;
/** Half the width of a cartoon character's head in world units: measured from its model once the film is set up, a per-kind estimate before that. Pats keep two heads this far apart. */
/** Seconds an animal that eats from the ground takes to step back at the end of an `eat` of `len` seconds whose head reached the food after `tc` seconds; at least one second of eating is left. */
export function eatBack(len: number, tc: number): number;
export function toonHead(actor: { headR?: number; spec: { kind: string; scale?: number } }): number;

/** A composition made by `film()`. */
export interface FilmComposition extends Composition {
  bpm: number;
  screenplay: { scenes: Timeline[]; marks: Record<string, number>; duration: number; steps: (TimelineStep & { scene: number })[] };
}

/**
 * Turns a screenplay into a composition.
 *
 * @example
 * export default film({
 *   id: 'hello-film', set: 'meadow',
 *   cast: { pip: { kind: 'critter', color: '#ff8fb3', at: [-3, 0] }, bolt: { kind: 'robot', at: [1.2, 0] } },
 *   script: [
 *     { shot: 'wide', title: 'HELLO', for: 2 },
 *     { pip: ['walk', { to: [-0.4, 0] }] },
 *     { shot: 'close:bolt', bolt: ['say', 'Oh! Hi there.'] },
 *   ],
 * });
 */
export function film<C extends string>(spec: Screenplay<C>): FilmComposition;

// ───────────────────────────────────────── Promo ─────────────────────────────────────────

/**
 * The templates of `promo()`. After adding your own to `TEMPLATES`, add its name here:
 *
 *   declare module 'vithree/kit' { interface PromoTemplates { 'my-format': true } }
 */
export interface PromoTemplates {
  /** A product ad: reveal → features → call to action. `headline`, `tagline`, `features`, `cta`. */
  'product-launch': true;
  /** A text reel: hook → points → follow. `kicker`, `hook`, `points`, `cta`. */
  reel: true;
  /** An app: phone with screens → features → download. `headline`, `tagline`, `features`, `cta`, `product.screens`. */
  'app-promo': true;
  /** Customer quotes → call to action. `kicker`, `headline`, `quotes`, `cta`. */
  testimonial: true;
  /** An event invite. `headline`, `tagline`, `date`, `place`, `lineup`, `cta`. */
  event: true;
  /** A discount announcement. `discount`, `headline`, `kicker`, `lines`, `cta`. */
  sale: true;
  /** 3 · 2 · 1 on the beat → product → call to action. `count`, `kicker`, `label`, `every`, `headline`, `tagline`, `cta`. */
  countdown: true;
  /** Two states compared with a wipe. `kicker`, `headline`, `before`, `after`, `cta`. */
  'before-after': true;
  /** A 3–5 second brand ident. `brand.logo`, `headline`, `tagline`, `for`. */
  'logo-sting': true;
  carousel: true;
  'feature-tour': true;
  /** A box lands, the lid opens, the product rises out → features with call-outs → call to action. `kicker`, `headline`, `tagline`, `box`, `features`, `cta`. */
  unboxing: true;
  /** "Us vs them": rows tick or cross on the beat, the winning column lifts forward → claim → call to action. `kicker`, `headline`, `us`, `them`, `rows`, `claim`, `every`, `cta`. */
  comparison: true;
  /** The old price is struck through and the digits roll down to the new one. `kicker`, `headline`, `was`, `now`, `badge`, `ends`, `timer`, `cta`. */
  'price-drop': true;
  /** A photographic light stage: light sweep → hero → macro details → features → splash or spray → call to action. `kicker`, `headline`, `tagline`, `details`, `features`, `splash`, `spray`, `cta`, `stage`. */
  premium: true;
  /** Your site in a browser window: the address is typed → a scroll through the page → close-ups → call to action. `kicker`, `headline`, `tagline`, `tour`, `features`, `cta`, `product.screens`. */
  'website-launch': true;
  /** Your app on a laptop that opens: steps with a cursor, zooms and new screens → one figure → call to action. `kicker`, `headline`, `tagline`, `steps`, `stepLabel`, `every`, `stat`, `cta`. */
  'saas-demo': true;
  /** A phone, with a tablet `beside` it if you like → features → call to action with badges. `kicker`, `headline`, `tagline`, `features`, `cta.badges`. */
  'app-launch': true;
  /** "What's new": a version badge → 1 to 6 changes on the screen → call to action. `version`, `headline`, `date`, `items`, `every`, `cta`. */
  changelog: true;
}

export type TemplateName = keyof PromoTemplates;
/** `wide` 1920×1080 · `square` 1080×1080 · `portrait` 1080×1350 · `reel`, `story` 1080×1920. */
export type FormatName = 'wide' | 'square' | 'portrait' | 'reel' | 'story';
/** How the title of a scene comes in. */
export type TextEnter = 'wave' | 'rise' | 'slide' | 'wipe' | 'mask-reveal' | 'type' | 'scale-pop' | 'blur-in' | 'split-letters' | 'glitch' | 'kinetic';
/** A logo that moves in on a `logo` scene. */
export type LogoMove = 'draw' | 'pop' | 'spin' | 'assemble' | 'shine';
export interface AnimatedLogo { file?: string; animate?: LogoMove }
/** What sits on the rim of a `tumbler`. */
export type GarnishKind = 'orange' | 'lemon' | 'lime' | 'grapefruit' | 'mint' | 'straw' | 'berries';
export type Garnish = GarnishKind | { kind: GarnishKind; cut?: 'wheel' | 'slice' };
export type SceneType = 'hero' | 'feature' | 'text' | 'stat' | 'quote' | 'cta' | 'countdown' | 'compare' | 'logo' | 'slide' | 'step' | 'unbox' | 'versus' | 'price' | 'detail' | 'splash' | 'spray' | 'pour' | 'reveal' | 'demo' | 'release';
export type ProductKind = 'can' | 'bottle' | 'box' | 'phone' | 'watch' | 'speaker' | 'image' | 'video' | 'model' | 'perfume' | 'tumbler' | 'jar' | 'flacon' | 'lipstick' | 'serum' | 'wine' | 'coffee' | 'earbuds' | 'laptop' | 'browser' | 'desktop' | 'tablet';
/** Products that show screenshots of your own site or app. */
export type DeviceKind = 'phone' | 'tablet' | 'laptop' | 'desktop' | 'browser';
export type ScreenTransition = 'push' | 'fade' | 'swap';
export type ShapeFamily = 'mixed' | 'balls' | 'rings' | 'gems' | 'soft' | 'blocks' | 'sharp' | 'loops' | 'toys' | 'gradient' | 'glass' | 'lines' | 'paper';
export type ShapeFinish = 'glossy' | 'matte' | 'metal' | 'candy';

export interface BrandColors {
  /** A top-to-bottom gradient, or one colour. */
  bg?: string | readonly [string, string];
  /** Kickers and the button. */
  accent?: string;
  text?: string;
  /** The light behind the product. */
  glow?: string;
  buttonText?: string;
  /** The floating decorations. */
  shapes?: readonly string[];
}

/** A pattern printed over the background gradient. */
export interface BrandPattern extends PatternOptions {
  /** Default: the accent colour. */
  color?: string;
  /** 0…1. Default 0.16. */
  amount?: number;
  /** Tiles across the frame height. Default 4. */
  tiles?: number;
}

export interface Brand {
  name?: string;
  /** A file in `films/assets/`; `{ file, animate }` moves it in on `logo` scenes. */
  logo?: string | AnimatedLogo;
  colors?: BrandColors;
  pattern?: PatternName | number | BrandPattern | false;
  typeface?: TypefaceSpec;
  /** A kit in `films/brands/<kit>.json` to start from; fields written here win. */
  kit?: string;
  /** Added to a call to action that has no handle of its own. */
  handle?: string;
  url?: string;
}

/** Where a tall screenshot is scrolled to: 0 (top) to 1 (bottom), or a scroll during the scene. */
export type ScreenScroll = number | { from?: number; to?: number; ease?: import('vithree').EasingName };
/** A stop of the pointer: `[x, y]` on the picture, 0…1; `click: false` only moves there. */
export type CursorStop = readonly [x: number, y: number] | { at: readonly [x: number, y: number]; click?: boolean };
/** What a `demo` scene can do. All places are fractions of the whole screenshot, from its top-left corner. */
export interface DemoOptions {
  /** Several screens in turn: each click of the cursor opens the next one; without a cursor they change on the beat. */
  screens?: readonly (number | PhoneScreen)[];
  /** Default `push` on phones and tablets, `fade` after a click on the others. */
  transition?: ScreenTransition;
  scroll?: ScreenScroll;
  /** The camera moves in on `[x, y, width, height]`. */
  zoom?: readonly [x: number, y: number, width: number, height: number];
  /** The part that lifts off the screen. Default: the `zoom`, when the screen does not change. */
  highlight?: boolean | readonly [x: number, y: number, width: number, height: number];
  cursor?: CursorStop | readonly CursorStop[];
  /** Which device, when the product has one `beside` it. */
  device?: DeviceKind;
}
export type BadgeName = 'phone' | 'tablet' | 'desktop' | 'web';
/** A generic "Get it on your phone" badge. */
export type Badge = BadgeName | { icon: BadgeName; small?: string; label?: string };

/** One screen of a phone or another device. */
export interface PhoneScreen {
  title?: string;
  value?: string;
  note?: string;
  heading?: string;
  /** Bar heights, 0…1. */
  chart?: readonly number[];
  /** `[name, amount]` rows. */
  items?: readonly (readonly [string, string])[];
  accent?: string;
  accent2?: string;
  bg?: string;
  /** A screenshot in `films/assets/`, cover-cropped. */
  image?: string;
  /** A screen recording in `films/assets/`, shown frame-accurately. */
  video?: string;
  /** Seconds into the clip to start from. */
  start?: number;
  /** `false` holds the last frame. Default `true`. */
  loop?: boolean;
  /** `false` hides the notch and home bar. */
  chrome?: boolean;
  /** `phone`: keep the strip with the notch free, in the colour of the top of the page (`vithree capture --device phone`). */
  bar?: boolean;
  /** Devices: a tall screenshot scrolls. */
  scroll?: ScreenScroll;
}

/** Fields shared by anything that shows a picture or clip from `films/assets/`. */
export interface MediaOptions {
  image?: string;
  video?: string;
  loop?: boolean;
  /** Treat a transparent image as a cut-out (automatic when it has transparency). */
  cutout?: boolean;
  /** Cut-out contact shadow: `false`, or its opacity 0…1. Default 0.7. */
  shadow?: boolean | number;
  /** Cut-out rim glow: `true` uses the accent colour. */
  glow?: boolean | string;
}

/** One page of a `carousel`. */
export interface CarouselItem extends MediaOptions, DemoOptions {
  /** `changelog`: "New", "Improved", "Fixed"… */
  tag?: string;
  screen?: number | PhoneScreen;
  product?: Product;
  kicker?: string;
  title?: string | readonly string[];
  caption?: string;
  body?: string;
  for?: number;
}

/** One step of a `feature-tour`. */
export interface TourStep extends DemoOptions {
  title?: string | readonly string[];
  body?: string;
  /** A short label with a line to a point on the screen. */
  callout?: string;
  /** Where the callout points: `[x, y]`, each 0…1 from the top-left of the screen. */
  at?: readonly [x: number, y: number];
  side?: 'left' | 'right';
  kicker?: string;
  /** An index into `product.screens`, or a screen drawn inline. */
  screen?: number | PhoneScreen;
  image?: string;
  video?: string;
  loop?: boolean;
  for?: number;
}

export interface Product extends MediaOptions {
  /** Default `'can'`. */
  kind?: ProductKind;
  label?: string;
  sub?: string;
  color?: string;
  accent?: string;
  /** Colour of the label text. */
  ink?: string;
  /** `model`: your own glTF/GLB in `public/`. `browser`: the address in the bar (default `brand.url` or `brand.handle`). */
  url?: string;
  /** `model`, instead of `url`: a Sculta script that builds the product (sizes in metres), or a `.sculta` file in `films/assets/`. Needs `sculta-3d` installed. */
  shape?: string;
  /** `browser`: the name on the tab, its icon (a file in `films/assets/`) and the frame. */
  tab?: string;
  icon?: string;
  theme?: 'light' | 'dark';
  /** A second, different device next to this one. */
  beside?: { kind: DeviceKind; screens?: readonly PhoneScreen[]; color?: string; url?: string; tab?: string; theme?: 'light' | 'dark'; label?: string };
  /** `phone`, `tablet`, `laptop`, `desktop`, `browser`. */
  screens?: readonly PhoneScreen[];
  /** `perfume`, `tumbler`, `bottle`, `flacon`, `serum`, `wine`, `coffee`: the colour of the liquid. */
  liquid?: string;
  /** `lipstick`: the colour of the lipstick itself (`color` is the lacquer of the case). */
  shade?: string;
  /** `lipstick`: how far it is wound out, 0…1 (default 1). It turns out in the first two seconds. */
  twist?: number;
  /** `earbuds`: how far the lid is open, 0…1 (default 0.65). */
  open?: number;
  /** `coffee`: steam rising from the cup (default true). */
  steam?: boolean;
  /** `perfume`, `tumbler`, `bottle`, `flacon`, `serum`: a colour tints the glass. `wine`: `false` removes the wine glass beside the bottle. */
  glass?: boolean | string;
  /** The metal of the cap or lid (`perfume`, `jar`, `bottle`, `lipstick`), the atomiser (`flacon`), the dropper (`serum`) or the capsule (`wine`): a name or any colour. */
  cap?: CapMetal | (string & {});
  /** Beads of water on the product (`perfume`, `tumbler`, `jar`, `flacon`, `serum`, `wine`; `bottle` and `can` on the stage). */
  condensation?: boolean;
  /** `tumbler`: bubbles rise through the drink. */
  bubbles?: boolean;
  /** `tumbler`: ice cubes; `true` is three, or 0 to 5. */
  ice?: boolean | number;
  /** `tumbler`: on the rim. */
  garnish?: Garnish | readonly Garnish[];
  /** `tumbler`: puts the label (or the brand's name) on the glass: `white`, `etched`, `gold` or a colour. */
  print?: 'white' | 'etched' | 'gold' | (string & {});
  /** `perfume`, `tumbler`, `bottle`, `flacon`, `serum`: how full, 0…1. `wine`: how full the wine glass is. */
  fill?: number;
}

export type CapMetal = 'gold' | 'silver' | 'rose' | 'copper' | 'steel' | 'black';
export type StageRig = 'softbox' | 'strips' | 'bright';
/** The light stage of an ad: studio lights, a reflecting floor, depth of field and a film grade. */
export interface PromoStage {
  /** Default `'softbox'`. */
  rig?: StageRig;
  /** Default `'gloss'` (`'seamless'` with the bright rig). */
  floor?: 'gloss' | 'wet' | 'seamless';
  /** One colour, or `[top, horizon]`. Default: a dark shade of `brand.colors.bg`. */
  backdrop?: string | readonly [top: string, horizon: string];
  /** The pool of light behind the product: a colour (default `brand.colors.glow`), `false`, or `{ color, power }`. */
  glow?: boolean | string | { color?: string; power?: number };
  /** Depth of field: `false`, or a strength 0…3. Default 1. */
  dof?: boolean | number;
  grade?: 'neutral' | 'warm' | 'cool' | 'rich' | 'mono' | { exposure?: number; contrast?: number; saturation?: number; lift?: number; shadows?: string; highlights?: string };
  /** Slow dust motes in the light. */
  dust?: boolean;
  /** `'auto'` (default): high on a GPU, draft on software GL. */
  quality?: 'auto' | 'draft' | 'standard' | 'high';
}
/** One macro shot of the `premium` template. */
export interface PromoDetail {
  /** The part of the product that fills the frame: `top`, `middle`, `base`, or one of `PRODUCT_PARTS[kind]`. */
  part: string;
  /** The part the focus starts on. */
  from?: string;
  kicker?: string;
  title?: string;
  body?: string;
  for?: number;
}

export interface CallToAction {
  kicker?: string;
  badges?: readonly Badge[];
  title?: string;
  button?: string;
  handle?: string;
}

/** The box of an `unboxing` ad. */
export interface UnboxBox {
  /** The base. Default off-white. */
  color?: string;
  /** The lid. Default: the accent colour. */
  lid?: string;
  accent?: string;
  /** Colour of the printed name. */
  ink?: string;
  /** Printed on the lid and the front. Default: `brand.name`. */
  label?: string;
  sub?: string;
}

/** One row of a `comparison`: `true` is a tick, `false` a cross, a short text is shown as written. */
export interface VersusRow {
  label: string;
  /** Default `true`. */
  us?: boolean | string;
  /** Default `false`. */
  them?: boolean | string;
}

/** A column of a `comparison`: its name, or `{ name }`. */
export type VersusSide = string | { name?: string };

/** A feature scene of `product-launch`, `app-promo` or `unboxing`; a `demo` scene of `website-launch` or `app-launch`. */
export interface PromoFeature extends DemoOptions {
  kicker?: string;
  title?: string | readonly string[];
  body?: string;
  screen?: number | PhoneScreen;
  /** A short label that points at the product. */
  callout?: string;
  /** Where the callout points: `[x, y]`, each 0…1 from the top-left of the product (default `[0.5, 0.36]`); on the stage also the name of a part. */
  at?: readonly [x: number, y: number] | string;
  side?: 'left' | 'right';
  for?: number;
}

/** One side of a before/after comparison. */
export interface CompareSide {
  /** The small heading. Default `Before` / `After`. */
  label?: string;
  title?: string | readonly string[];
  body?: string;
  /** A file in `films/assets/`; give one on both sides. */
  image?: string;
  /** Phone screen to show. */
  screen?: number;
}

/** A whole number shows `3, 2, 1`; a list is shown as written. */
export type CountValue = number | string | readonly (string | number)[];

/** One scene of an ad you structure yourself. Which fields matter depends on `type`. */
export interface PromoScene extends MediaOptions, DemoOptions {
  type: SceneType;
  /** `slide`. */
  product?: Product;
  caption?: string;
  /** `step`, `feature`. */
  callout?: string;
  side?: 'left' | 'right';
  /** Length in seconds; rounded to whole beats. */
  for?: number;
  kicker?: string;
  title?: string | readonly string[] | null;
  tagline?: string;
  body?: string;
  /** `text`. */
  lines?: readonly string[];
  /** `stat`. */
  value?: string;
  label?: string;
  /** `quote`. */
  quote?: string;
  author?: string;
  role?: string;
  stars?: number;
  /** `release`. */
  version?: string | number;
  date?: string | number;
  /** `cta`. */
  badges?: readonly Badge[];
  button?: string;
  handle?: string;
  /** Phone screen to show: an index into `product.screens`, or a screen drawn inline. */
  screen?: number | PhoneScreen;
  /** `countdown`. */
  count?: CountValue;
  /** `countdown`: seconds per value. Default 1. */
  every?: number;
  /** `compare`. */
  before?: CompareSide;
  after?: CompareSide;
  /** `compare`: where the wipe starts, 0…1 through the scene. Default 0.5. `step`: the callout target `[x, y]`. `feature` on the stage: also the name of a part. */
  at?: number | readonly [x: number, y: number] | string;
  /** `detail`: the part of the product the macro shot fills the frame with, and the part the focus starts on. */
  part?: string;
  from?: string;
  /** `logo`: a file in `films/assets/`, and how it comes in. */
  logo?: string | AnimatedLogo;
  /** How the title comes in. */
  enter?: TextEnter;
  /** `text`: lines that fill the frame edge to edge. */
  big?: boolean;
  /** `unbox`. */
  box?: UnboxBox;
  /** `versus`. */
  us?: VersusSide;
  them?: VersusSide;
  rows?: readonly VersusRow[];
  claim?: string;
  /** `price`: a plain price (the same as `now` without `was`). */
  price?: string | number;
  /** `price`: the old price, struck through. */
  was?: string | number;
  now?: string | number;
  badge?: string | false;
  ends?: string;
  timer?: string;
}

export interface PromoMusicOptions {
  /** A track in `films/music/`. */
  file?: string;
  /** Scenes last whole beats of this tempo (`npm run tempo <file>` measures it). */
  bpm?: number;
  /** Where in the track the video starts, in seconds. */
  offset?: number;
  level?: number;
  style?: MusicStyle;
}

/**
 * An ad or social video as data: brand + product + template. This is also the shape of a promo in
 * `films/<id>.json` (see docs/promo.md and docs/promo.schema.json).
 *
 * @example
 * // annotate with the JSDoc tag: @type {import('vithree/kit').Promo}
 * const ad = {
 *   template: 'product-launch', format: 'reel',
 *   brand: { name: 'FIZZ' }, product: { kind: 'can', label: 'FIZZ' },
 *   headline: 'MANGO FIZZ', cta: { title: 'Try it today', button: 'Shop now' },
 * };
 */
export interface Promo {
  /** JSON files only: `"../docs/promo.schema.json"`. Ignored by `promo()`. */
  $schema?: string;
  id?: string;
  /** Default `'product-launch'`. Ignored when `scenes` is given. */
  template?: TemplateName;
  /** Default `'wide'`. */
  format?: FormatName;
  /** JSON files only: one video per format (`my-ad`, `my-ad-reel`, …), all with identical timing. */
  formats?: readonly FormatName[];
  /** `[width, height]` instead of a format. */
  size?: readonly [width: number, height: number];
  fps?: number;
  /** An object, or the name of a kit in `films/brands/`. */
  brand?: Brand | string;
  /** `carousel`: 2 to 8 pages. `changelog`: 1 to 6 changes. */
  items?: readonly CarouselItem[];
  /** `feature-tour`: 2 to 6 steps. `saas-demo`: 1 to 6. */
  steps?: readonly TourStep[];
  /** `saas-demo`: the word before the step number (default `Step`) and one figure before the call to action. */
  stepLabel?: string;
  stat?: { value: string | number; label?: string; kicker?: string; for?: number };
  /** `website-launch`: words for the scroll through the page; `false` leaves it out. */
  tour?: boolean | { kicker?: string; title?: string | readonly string[]; body?: string; scroll?: ScreenScroll; for?: number };
  /** `changelog`. */
  version?: string | number;
  /** `carousel`: `false` hides the page dots. */
  pager?: boolean;
  /** `unboxing`: the box the product comes out of. */
  box?: UnboxBox;
  /** `comparison`: our column (default `brand.name`) and theirs (default `Others`). */
  us?: VersusSide;
  them?: VersusSide;
  /** `comparison`: 2 to 6 rows. */
  rows?: readonly VersusRow[];
  /** `comparison`: replaces the headline when the winning column lifts forward. */
  claim?: string;
  /** `price-drop`: the old and the new price, e.g. `"$129"` and `"$79"`. */
  was?: string | number;
  now?: string | number;
  /** `price-drop`: the sticker. Default: the saving worked out from the prices; `false` for none. */
  badge?: string | false;
  /** `price-drop`: a pill under the price (`"Ends Sunday"`), or the words before `timer`. */
  ends?: string;
  /** `price-drop`: a clock that counts down, e.g. `"11:59:59"`. */
  timer?: string;
  /** Leave it out for a text-only video. */
  product?: Product;
  /** Shoot the ad on a photographic light stage (needs a `product`). `detail`, `splash`, `spray` and `reveal` scenes turn it on. */
  stage?: boolean | StageRig | PromoStage;
  /** Rendering skills (docs/skills.md). */
  skills?: SkillsSpec;
  /** `premium`: one macro shot each. */
  details?: readonly PromoDetail[];
  /** `premium`: a drop falls beside the product; `true`, or the words shown with it. */
  splash?: boolean | { kicker?: string; title?: string; body?: string; for?: number };
  /** `premium`: the atomiser is pressed and a fine mist opens beside the product (`flacon`). `true`, or the words shown with it. */
  spray?: boolean | { kicker?: string; title?: string; body?: string; for?: number };
  /** `premium`: the glass is filled (`tumbler`). `true`, or the words shown with it. */
  pour?: boolean | { kicker?: string; title?: string; body?: string; for?: number };
  /** How titles come in, on every scene that does not say. Default: by template, `design` or brand. */
  enter?: TextEnter;
  /** Default `'upbeat'`; `false` is silence. */
  music?: MusicStyle | false | PromoMusicOptions;
  /** Leaves the background out: the ad renders see-through (webm, or ProRes 4444 with `--as mov`). Not with a `stage`. */
  background?: 'transparent';
  /** Floating decorations: `false` removes them, a number sets how many. */
  shapes?: boolean | number;
  /** `gradient`, `glass`, `lines` and `paper` are drawn into the background; the others are floating solids with a `finish`. Default: by template. */
  shapeStyle?: ShapeFamily | { family?: ShapeFamily; finish?: ShapeFinish };
  /** Any word or number: palette, background pattern, typeface and shape style. */
  design?: Seed | boolean;
  /** Seed of the floating shapes. */
  seed?: number;
  peak?: number;
  sfxLevel?: number;
  // Template content
  headline?: string | readonly string[];
  tagline?: string;
  kicker?: string;
  /** `sale`. */
  discount?: string;
  /** `event`. */
  date?: string;
  place?: string;
  lineup?: readonly string[];
  lineupTitle?: string;
  /** `countdown`. */
  count?: CountValue;
  label?: string;
  every?: number;
  /** `before-after`. */
  before?: CompareSide;
  after?: CompareSide;
  /** `logo-sting`: length in seconds. */
  for?: number;
  /** `reel`. */
  hook?: string | readonly string[];
  points?: readonly { title?: string; body?: string }[];
  /** `sale`. */
  lines?: readonly string[];
  /** `product-launch`, `app-promo`, `unboxing`. */
  features?: readonly PromoFeature[];
  /** `testimonial`. */
  quotes?: readonly { quote?: string; author?: string; role?: string; stars?: number }[];
  cta?: CallToAction;
  /** Your own structure instead of a template. */
  scenes?: readonly PromoScene[];
}

/** A scene with its place on the timeline, in seconds. */
export type PromoBlock = PromoScene & { t0: number; t1: number; [key: string]: unknown };

/** A composition made by `promo()`. */
export interface PromoComposition extends Composition {
  bpm: number;
  promo: { blocks: PromoBlock[]; duration: number };
}

/**
 * Builds a product ad, reel, app promo or sale post.
 *
 * @example
 * export default promo({
 *   id: 'fizz', template: 'product-launch', format: 'wide',
 *   brand: { name: 'FIZZ', colors: { bg: ['#ff7a1a', '#ffc21a'], accent: '#ffffff' } },
 *   product: { kind: 'can', label: 'FIZZ' },
 *   headline: 'MANGO FIZZ', tagline: 'Sparkling. Real fruit. Zero sugar.',
 *   features: [{ title: 'Real mango', body: 'Pressed, not flavoured.' }],
 *   cta: { title: 'Try it today', button: 'Shop now' },
 * });
 */
export function promo(spec: Promo): PromoComposition;

/** `[width, height]` of each format. */
export const FORMATS: Record<FormatName, [number, number]>;

/**
 * Templates: content → scenes. Add your own (and its name to `PromoTemplates`).
 *
 * @example
 * TEMPLATES['my-format'] = (spec) => [{ type: 'hero', title: spec.headline }, { type: 'cta', ...spec.cta }];
 */
export const TEMPLATES: Record<string, (spec: Promo) => (PromoScene | null | undefined | false)[]>;

/** The look an ad's `design` seed picks. */
export interface PromoDesign {
  seed: number;
  palette: Palette;
  colors: Required<Omit<BrandColors, 'bg'>> & { bg: [string, string] };
  pattern: BrandPattern | null;
  shapes: { family: ShapeFamily; finish?: ShapeFinish };
}
export function promoDesign(seed: Seed): PromoDesign;

export const PRODUCT_KINDS: ProductKind[];
export const DEVICE_KINDS: DeviceKind[];
export const SCREEN_TRANSITIONS: ScreenTransition[];
/** `[width, height, pixel ratio]` of the screenshot each device wants, in CSS pixels. */
export const DEVICE_VIEWPORTS: Record<DeviceKind, [width: number, height: number, ratio: number]>;
/** A device in metres, standing on y = 0, whose screen shows pictures sharply. `promo()` drives it in `demo` scenes; use it in your own scenes too. */
export function createDevice(options?: { kind?: DeviceKind; screens?: readonly PhoneScreen[]; color?: string; accent?: string; label?: string; url?: string; tab?: string; icon?: string; theme?: 'light' | 'dark'; windowRatio?: number; fps?: number; stable?: boolean; stage?: boolean; maxTexture?: number; anisotropy?: number }): Promise<{
  root: THREE.Group; kind: DeviceKind; width: number; height: number; depth: number;
  /** What is on the screen: a transition of `mix` 0…1 from screen `a` to `b`, each scrolled 0…1. */
  show(state?: { a?: number; b?: number; mix?: number; mode?: ScreenTransition; scrollA?: number; scrollB?: number; power?: number }): void;
  /** `laptop`: the lid, 0 (closed) to 1. */
  open(amount: number): void;
  /** `browser`: how much of the address is typed, 0…1. */
  address(amount: number, caret?: boolean): void;
  /** Lifts `[x0, y0, x1, y1]` (fractions of the visible screen) off it. */
  highlight(box: readonly number[] | null, amount?: number, options?: { dim?: number; grow?: number }): void;
  /** The pointer at `[x, y]` (fractions of the visible screen); `null` hides it. */
  cursor(at: readonly number[] | null, options?: { size?: number; alpha?: number; press?: number; ring?: number }): void;
}>;
/**
 * A 3D product, 1 unit tall. For `image` and `model`, `url` is the address of the file.
 * `stable: true` draws labels and screens with the software rasteriser: the same pixels on every page load (the default).
 */
/** Builds a solid from a Sculta script on the vithree server and returns it as a scene (metres, +y up). Needs `sculta-3d` installed. */
export function loadShape(source: string | { file: string; name?: string }): Promise<{ scene: THREE.Group; size: [number, number, number]; parts: string[] }>;
export function createProduct(options?: Omit<Product, 'image'> & { stable?: boolean; stage?: boolean; detail?: number }): Promise<{
  root: THREE.Group; kind: ProductKind; sway: boolean; setScreen: ((index: number) => void) | null;
  /** Animated parts (bubbles, running drops). */
  update?: (time: number) => void;
  /** With `stage: true`: the product in metres, standing on y = 0, and its named parts. */
  real?: { height: number; width: number; depth: number; liquid?: string; spray?: { at: number[]; dir: number[] }; parts: Record<string, ProductPart> } | null;
  /** `flacon`: pushes the atomiser head down, 0…1. */
  press?: ((amount: number) => void) | null;
}>;
/** A place on a product for a macro shot: where to look (metres), how big it is, and the angle it looks best from. */
export interface ProductPart { at: [x: number, y: number, z: number]; r: number; az: number; el: number }
/** Metals for `product.cap`. */
export const CAP_METALS: Record<CapMetal, string>;
/** The named parts of each product kind (for `detail` scenes and callouts on the stage). */
export const PRODUCT_PARTS: Partial<Record<ProductKind, string[]>>;
/** Parts every product has: `top`, `middle`, `base`. */
export const PRODUCT_ANY_PART: string[];
/** Kinds with an atomiser: the only ones a `spray` scene can shoot. */
export const PRODUCT_SPRAY: ProductKind[];
/** Kinds a `pour` scene can fill. */
export const PRODUCT_POUR: ProductKind[];

// ───────────────────────────────────────── Landscape ─────────────────────────────────────────

/** Smoothstep on 0…1: `t² (3 − 2t)`. */
export function fade(t: number): number;
/** Seeded fractal value noise, 0…1. `period` makes it tile. */
export function fbm(x: number, y: number, octaves?: number, period?: number): number;
/** Smoothstep between two edges. */
export function sstep(edge0: number, edge1: number, x: number): number;
/** Height of the landscape's terrain at a point. Water level is y = 0. */
export function terrainHeight(x: number, z: number): number;

export interface Landscape {
  scene: THREE.Scene;
  sunDir: THREE.Vector3;
  sun: THREE.DirectionalLight;
  water: THREE.Mesh;
  terrain: THREE.Mesh;
  /**
   * `time` in seconds, `day` 0 → 1 from sunrise to morning, `focus` the point the shadows centre on. `sun` (`[elevation, azimuth]` in degrees)
   * places the sun apart from `day`; `haze` multiplies the fog (default 1).
   */
  update(time: number, day: number, focus: { x: number; z: number }, options?: { sun?: readonly [elevation: number, azimuth: number] | null; haze?: number }): void;
}

/**
 * Terrain, lake, physical sky, forest, clouds and a sun with shadows, in one call.
 *
 * @example
 * const land = createLandscape({ renderer, aspect });
 * land.update(time, day, camera.position);
 */
export function createLandscape(options: { renderer: THREE.WebGLRenderer; aspect?: number }): Landscape;

// ───────────────────────────────────────── Ocean ─────────────────────────────────────────

export interface OceanWave { dx: number; dz: number; k: number; a: number; w: number; phase: number; q: number; length: number }

export interface OceanWaveOptions {
  /** Default 7. */
  seed?: number;
  /** Direction the waves travel towards, in degrees (0 is `+z`). Default 25. */
  wind?: number;
  /** Wave height multiplier. Default 1. */
  height?: number;
  /** 0…1, how sharp the crests are. Default 0.85. */
  choppiness?: number;
  /** Longest and shortest wavelength in metres. Defaults 70 and 0.14. */
  longest?: number;
  shortest?: number;
  /** How far the wave directions fan out. Default 1. */
  spread?: number;
}

/** The wave table on its own. `geo` is how many of the waves move the surface. */
export function oceanWaves(options?: OceanWaveOptions & { count?: number }): OceanWave[] & { geo: number };

export interface OceanOptions extends OceanWaveOptions {
  /** Needed for the sky reflection and the sky lighting of other objects. */
  renderer?: THREE.WebGLRenderer;
  /** Add the ocean to a scene of your own. */
  scene?: THREE.Scene;
  /** Number of waves. Default 44. */
  waves?: number;
  /** Deep water. Default `'#05253a'`. */
  color?: THREE.ColorRepresentation;
  /** Light coming through the crests. Default `'#1fa390'`. */
  scatter?: THREE.ColorRepresentation;
  /** 0…1, amount of whitecaps. Default 0.5. */
  foam?: number;
  /** Haze towards the horizon. Default 1. */
  fog?: number;
  /** Glow around the sun. Default 1. */
  haze?: number;
  /** `[elevation, azimuth]` in degrees. Default `[6, 180]`. */
  sun?: readonly [elevation: number, azimuth: number];
  /** Cloud cover, 0…1. Default 0.4. */
  clouds?: number;
  cloudTime?: number;
  radius?: number;
  arc?: number;
  segments?: number;
  rings?: number;
}

export interface Ocean {
  scene: THREE.Scene;
  mesh: THREE.Mesh;
  sky: THREE.Mesh;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  sunDir: THREE.Vector3;
  waves: OceanWave[] & { geo: number };
  /** Once per frame, after the camera is placed. `foam`: up to four `[x, z, radius, strength]`. */
  update(time: number, camera: THREE.Camera, options?: { sun?: readonly [number, number]; foam?: readonly (readonly [x: number, z: number, radius: number, strength?: number])[] }): void;
  /** The surface at a world position. `size`: waves shorter than this (metres) are ignored. */
  sample(x: number, z: number, time: number, options?: { size?: number; target?: THREE.Vector3 }): { y: number; normal: THREE.Vector3 };
  heightAt(x: number, z: number, time: number, options?: { size?: number }): number;
  /** Floats an object whose rest position is `(x, z)`: sets its position and rotation. */
  ride<T extends THREE.Object3D>(object: T, x: number, z: number, time: number, options?: { yaw?: number; draft?: number; tilt?: number; size?: number }): T;
  dispose(): void;
}

/**
 * Open water: Gerstner waves in closed form, a physical sky with clouds, sun and sky lighting.
 *
 * @example
 * const ocean = createOcean({ renderer, wind: 28, foam: 0.6 });
 * ocean.ride(boat, 0, -20, time, { size: 9 });
 * ocean.update(time, camera);   // call last
 */
export function createOcean(options?: OceanOptions): Ocean;

// ───────────────────────────────────────── City ─────────────────────────────────────────

/** The layer rain and light cones live on: `camera.layers.enable(CITY_FX_LAYER)`. */
export const CITY_FX_LAYER: 1;

export interface CityLayoutOptions {
  seed?: number;
  /** Range of block columns, `[from, to]`. Default `[-14, 14]`. */
  cols?: readonly [number, number];
  /** Range of block rows. Default `[-42, 5]`. */
  rows?: readonly [number, number];
  /** Block size in metres. Default 30. */
  cell?: number;
  /** Road width. Default 5. */
  road?: number;
  avenue?: number;
  sidewalk?: number;
  /** Density of neon signs. Default 1. */
  signs?: number;
}

export interface CityLayout {
  parts: Record<string, number>[];
  buildings: Record<string, unknown>[];
  signs: Record<string, any>[];
  lamps: [x: number, y: number, z: number][];
  beacons: unknown[];
  grid: { cols: [number, number]; rows: [number, number]; cell: number; road: number; sidewalk: number; avenue: number; lampX: number; lampZ: number; lampY: number };
}

/** The plan of a city as plain data. */
export function cityLayout(options?: CityLayoutOptions): CityLayout;
/** The colour of a neon sign for a value 0…1 (the same palette as the city shader). */
export function neonColor(t: number): THREE.Color;

export interface LightCone {
  position: readonly [number, number, number];
  /** Default `[0, -1, 0]`. */
  direction?: readonly [number, number, number];
  length?: number;
  radius?: number;
  flat?: number;
  color?: THREE.ColorRepresentation;
  intensity?: number;
}

export interface LightConeOptions { count?: number; density?: number; far?: number; layer?: number; segments?: number }
export type LightConeMesh = THREE.InstancedMesh & { setCone(index: number, cone: LightCone): void; update(time: number): void };

/** Instanced additive cones for haze under lamps, headlights and searchlights. */
export function createLightCones(list: readonly LightCone[], options?: LightConeOptions): LightConeMesh;
/** One light cone. */
export function createLightCone(cone?: Partial<LightCone>, options?: LightConeOptions): LightConeMesh;

export interface RainOptions {
  count?: number;
  /** Size of the box around the camera the drops wrap in. */
  box?: readonly [number, number, number];
  speed?: number;
  /** `[x, z]`. */
  wind?: readonly [number, number];
  length?: number;
  width?: number;
  opacity?: number;
  color?: THREE.ColorRepresentation;
  /** Pixel height of the output. */
  height?: number;
  density?: number;
  seed?: number;
  /** A grid of lamps the drops light up under. */
  lamps?: { cell: number; x: number; z: number; y: number; color?: THREE.ColorRepresentation } | null;
  layer?: number;
}

/** Closed-form rain: every streak's position is a function of time. */
export function createRain(options?: RainOptions): THREE.Mesh & { update(time: number, options?: { flash?: number }): void };
/** The 0…1 envelope of a lightning strike `dt` seconds ago: three short pulses. */
export function lightningFlash(dt: number): number;
/** An overcast night sky, lit from below by the city and from inside by lightning. */
export function createStormSky(options?: { radius?: number; glow?: THREE.ColorRepresentation; zenith?: THREE.ColorRepresentation; flashColor?: THREE.ColorRepresentation }): THREE.Mesh & { update(time: number, options?: { flash?: number; dir?: readonly [number, number, number] }): void };
/** A seeded bolt. `strike(dt)` sets its brightness and returns the flash envelope. */
export function createLightning(options?: { seed?: number; from?: readonly [number, number, number]; to?: readonly [number, number, number]; width?: number; branches?: number; jitter?: number; color?: THREE.ColorRepresentation; power?: number }): THREE.Mesh & { strike(dt: number): number };

export interface CityOptions extends CityLayoutOptions {
  /** Output size, for the street reflection. */
  width?: number;
  height?: number;
  fog?: THREE.ColorRepresentation;
  haze?: THREE.ColorRepresentation;
  /** Use the same value for `scene.fog = new THREE.FogExp2(fog, density)`. */
  density?: number;
  wet?: number;
  rain?: number;
  /** Seconds over which window lights change. */
  span?: number;
  /** Light cones under the street lamps. Default true. */
  cones?: boolean;
  reflection?: number;
}

export interface City {
  group: THREE.Group;
  layout: CityLayout;
  buildings: CityLayout['buildings'];
  lamps: [number, number, number][];
  signs: CityLayout['signs'];
  grid: CityLayout['grid'];
  mesh: THREE.InstancedMesh;
  ground: THREE.Mesh;
  cones: LightConeMesh | null | undefined;
  beacons: THREE.Object3D;
  uniforms: Record<string, { value: any }>;
  update(time: number, options?: { flash?: number }): void;
}

/**
 * A rainy night city without assets: seeded buildings, a wet street, lamps with light cones, beacons.
 *
 * @example
 * const city = createCity({ seed: 5, width, height });
 * scene.add(city.group);
 * city.update(time, { flash: lightningFlash(time - 17.6) });
 */
export function createCity(options?: CityOptions): City;


// ───────────────────────────────────────── Forest ─────────────────────────────────────────

/** An ellipse with no trees: `[x, z, rx, rz = rx, degrees = 0]`. */
export type ForestClearing = readonly [x: number, z: number, rx: number, rz?: number, deg?: number] | { x: number; z: number; rx: number; rz?: number; deg?: number; grass?: ForestGrass };
/** Multipliers for the grass: `1` is the forest's own. */
export interface ForestGrass { height?: number; density?: number; }
export type ForestSeasonName = 'spring' | 'summer' | 'autumn' | 'winter';
/** The numbers behind a season, all 0…1; every one can be animated in `update`. */
export interface ForestSeasonValues {
  /** Snow on the ground, rocks, boughs and branches. */
  snow?: number;
  /** Leaves left on the broadleaf trees; `0` is bare branches. */
  leaves?: number;
  /** Leaves turning, and litter under the trees. */
  autumn?: number;
  fresh?: number; blossom?: number;
  /** Grass and ferns turning to straw. */
  dry?: number;
  /** The river freezing from its banks. */
  ice?: number;
}
/** A season, or a blend: `['autumn', 'winter', 0.4]`. */
export type ForestSeason = ForestSeasonName | readonly [from: ForestSeasonName, to: ForestSeasonName, mix: number];
export type ForestPart = 'ground' | 'bark' | 'leaf' | 'needle' | 'fern' | 'grass' | 'rock' | 'water';
/** GLSL for one part: `color` before lighting, `light` after it and before the fog. Both write `color` and read `worldPos`, `worldNormal`, `snow`, `forestNoise(vec2)`. */
export interface ForestShade { pars?: string; color?: string; light?: string; }
/** Per tree, `stride` floats: `[x, y, z, size, rot, species (0 conifer / 1 broadleaf), tone, rnd]`. The first `dynamic` trees are the inner zone. */
export interface ForestLayout { count: number; dynamic: number; stride: 8; data: Float32Array; }
/**
 * `haze` is uniform; `mist` hugs the ground above `base` and thins with `falloff`; `veil` is a second, taller layer (`veilFalloff`, `veilBase`)
 * that carries shafts seen from the air. `patchy` (0…1) breaks the mist into banks. `tint` scales the horizon colour the fog takes; `max` clamps it.
 * `tintSun` is the tint towards the sun (default: the same as `tint`).
 */
export interface ForestFog {
  haze?: number; mist?: number; falloff?: number; base?: number; tint?: number | readonly [number, number, number]; tintSun?: number | readonly [number, number, number] | null; max?: number;
  veil?: number; veilFalloff?: number; veilBase?: number; patchy?: number;
}
/**
 * `haze` weighs the uniform haze in the shafts and `forward` the glare towards the sun. `shafts` (0…1) splits the sunlight into beams
 * `shaftWidth` metres wide that light `shaftCover` of the scene, in the air and on the ground. `steps` is fixed at creation.
 */
export interface ForestRays { gain?: number; far?: number; steps?: number; haze?: number; forward?: number; shafts?: number; shaftWidth?: number; shaftCover?: number; }
/** The physical sky: Rayleigh and Mie scattering, the Mie lobe, and the brightness of the sun's disc (0…1). */
export interface ForestSky { rayleigh?: number; mie?: number; mieG?: number; disc?: number; }
/**
 * Light inside the forest: `gain` of the `color` the sunlit ground sends back (default 0), a multiplier on the sky's ambient light (`sky`, default 1)
 * and how much leaves glow against the sun (`glow`, default 0.9).
 */
export interface ForestBounce { color?: THREE.ColorRepresentation; gain?: number; sky?: number; glow?: number; }
export interface ForestUpdate extends ForestSeasonValues {
  /** Only for a forest created with a season. Also sets sun, fog and motes unless you give them. */
  season?: ForestSeason;
  /** `[elevation, azimuth]` in degrees. */
  sun?: readonly [elevation: number, azimuth: number];
  /** Overrides the colour of the sunlight and the shafts (otherwise it follows the elevation). */
  sunColor?: THREE.ColorRepresentation | null;
  sky?: ForestSky;
  fog?: ForestFog;
  rays?: ForestRays;
  shadow?: { span?: number; focus?: readonly [number, number, number]; reach?: number; /** Share of the foliage that casts no shadow, 0…1: patches of sun. */ thin?: number };
  bounce?: ForestBounce;
  /** `[direction in degrees, strength]`. */
  wind?: readonly [direction: number, strength: number];
  motes?: number;
}
export type ForestTrees = 'mixed' | 'broadleaf' | 'conifer';
export const FOREST_TREES: ForestTrees[];
/** Patches of sun: `amount` 0…1, `cover` the share kept in leaf shade, `shade` the light left in it. */
export interface ForestDapple { amount?: number; cover?: number; shade?: number }
export interface ForestOptions extends ForestSeasonValues {
  /** Tree mix. Default `'mixed'`: conifers on the heights, broadleaf in the valleys, in groups. */
  trees?: ForestTrees;
  /** Flowers, mushrooms, fallen logs and stumps, 0…1. Default 0. */
  flora?: number;
  /** Moving patches of sunlight on every surface. Default 0. */
  dapple?: number | ForestDapple;
  /** A trodden path through `[x, z]`, in the compass direction `deg`. */
  path?: { x?: number; z?: number; deg?: number; phase?: number } | null;
  season?: ForestSeason | null;
  grass?: ForestGrass;
  /** Distances (m) over which the nearest conifers fade to full branches, or false. Default [20, 27]. */
  near?: boolean | readonly [number, number];
  /** Places kept free for props: `[x, z, radius]`. */
  clear?: readonly (readonly [x: number, z: number, r: number])[];
  /** Called once per part; return GLSL for it, or nothing. */
  onShade?: ((info: { part: ForestPart; uniforms: Record<string, { value: any }> }) => ForestShade | null | undefined | void) | null;
  /** `'auto'` is `'draft'` under software GL. Default `'high'`. */
  quality?: 'high' | 'draft' | 'auto';
  renderer: THREE.WebGLRenderer; width: number; height: number; scene?: THREE.Scene; seed?: number;
  radius?: number; inner?: number; spacing?: number; farSpacing?: number; clearings?: readonly ForestClearing[]; segments?: number;
  lod?: readonly [number, number, number, number]; sun?: readonly [number, number]; sunColor?: THREE.ColorRepresentation | null; sky?: ForestSky;
  /** Cloud bands in the sky, 0…1. */
  clouds?: number; fog?: ForestFog; rays?: ForestRays;
  shadow?: { span?: number; size?: number; reach?: number; thin?: number }; bounce?: ForestBounce; wind?: readonly [number, number]; undergrowth?: number;
  /** Shrubs and boulders in the meadows and along the forest edge, 0…1. */
  scatter?: number; motes?: number;
}
export interface Forest {
  scene: THREE.Scene; layout: ForestLayout; uniforms: Record<string, { value: any }>;
  sun: THREE.DirectionalLight; hemi: THREE.HemisphereLight; sunDir: THREE.Vector3; sky: THREE.Mesh;
  terrain: THREE.Mesh; water: THREE.Mesh; motes: THREE.Points;
  heightAt(x: number, z: number): number;
  coverAt(x: number, z: number): number;
  normalAt(x: number, z: number, target?: THREE.Vector3): THREE.Vector3;
  grassAt(x: number, z: number): { height: number; density: number };
  /** Removes undergrowth, stones, shrubs and trees within `r` metres. Call it in `setup()`, not while rendering. */
  clear(x: number, z: number, r: number): void;
  seasonal: boolean; draft: boolean; height: number;
  /** Call every frame after placing the camera; depends only on `time` and the camera. */
  update(time: number, camera: THREE.Camera, options?: ForestUpdate): void;
  dispose(): void;
}
/** Terrain height in metres; the river's water level is `y = 0`. */
export function forestHeight(x: number, z: number, seed?: number): number;
/** Tree density 0…1 at a point. */
export function forestCover(x: number, z: number, options?: { seed?: number; clearings?: readonly ForestClearing[] }): number;
/** Seeded tree placement, usable on its own to put your objects in the same world. */
export function forestLayout(options?: {
  seed?: number; radius?: number; inner?: number; spacing?: number; farSpacing?: number; clearings?: readonly ForestClearing[];
  water?: number; height?: ((x: number, z: number) => number) | null; cover?: ((x: number, z: number) => number) | null;
}): ForestLayout;
/** A flock of birds on analytic paths. */
export function createFlock(options?: {
  count?: number; seed?: number; from?: readonly [number, number, number]; velocity?: readonly [number, number, number];
  spread?: readonly [number, number, number]; size?: number; start?: number; color?: string; fog?: Record<string, { value: any }> | null;
}): THREE.Mesh & { update(time: number): void };
/**
 * A forest with no assets: instanced trees with level of detail, undergrowth in the wind, light shafts, mist, a river.
 *
 * @example
 * const forest = createForest({ renderer, width, height, seed: 4 });
 * forest.update(t, camera, { sun: [7, 232] });
 */
export function createForest(options: ForestOptions): Forest;
export type LakeTime = 'dawn' | 'day' | 'dusk' | 'night';
export type LakeShore = 'jetty' | 'boat' | 'wild';
export const LAKE_TIMES: LakeTime[];
export const LAKE_SHORES: LakeShore[];
export interface LakeOptions extends Omit<ForestOptions, 'path'> {
  time?: LakeTime;
  /** What lies on the shore; the seed chooses when absent. */
  shore?: LakeShore | null;
  /** Birds far away in the sky. Default 9, none at night. */
  birds?: number;
  /** Rings of raindrops on the water, 0…1. */
  rain?: number;
}
export interface Lake extends Forest {
  origin: [number, number]; waterLevel: number; time: LakeTime; shore: LakeShore; preset: Record<string, unknown>;
  obstacles: { x: number; z: number; r: number; h: number; name: string }[];
  /** Distance to the waterline in metres: positive on land, negative on the water. */
  dist(x: number, z: number): number;
}
/** The shore of a mountain lake, in metres. `[0, 0]` is on the beach and the water lies towards −z. */
export function createLake(options: LakeOptions): Lake;
export const FOREST_SEASONS: ForestSeasonName[];
/** The numbers of a season, or of a blend of two; spread them into `update`. */
export function forestSeason(from: ForestSeasonName, to?: ForestSeasonName, mix?: number): Required<ForestSeasonValues> & { motes: number; sun: [number, number]; fog: ForestFog };
/** GLSL: `vec3 fFog(vec3 color, vec3 worldPosition)`, with its uniforms in `forest.uniforms`. */
export const FOREST_FOG: string;

export type PrecipitationKind = 'snow' | 'rain' | 'leaves' | 'petals' | 'pollen';
export const PRECIPITATION_KINDS: PrecipitationKind[];
export interface PrecipitationOptions {
  kind?: PrecipitationKind; forest?: Forest | null; seed?: number; count?: number;
  /** Smallest and largest particle, metres. */
  size?: readonly [number, number];
  /** Fall speed and wind carry (m/s), side-to-side swing (m). */
  speed?: number; drift?: number; sway?: number;
  /** Exposure in seconds: the length of the motion streak. */
  shutter?: number;
  /** Lens opening and focus distance, metres. */
  aperture?: number; focus?: number;
  opacity?: number; color?: THREE.ColorRepresentation | readonly THREE.ColorRepresentation[];
  /** `[direction in degrees, strength]`; keep it constant over a film. */
  wind?: readonly [direction: number, strength: number] | null;
  /** Without a forest: the colour of the light, and the haze. */
  light?: THREE.ColorRepresentation; fog?: { color?: THREE.ColorRepresentation; density?: number } | null;
}
/** Snow, rain, leaves, petals or pollen around the camera; a pure function of the time. Add it to the scene and update it after the forest. */
export function createPrecipitation(options?: PrecipitationOptions): THREE.Mesh & {
  update(time: number, camera: THREE.Camera, options?: { amount?: number; focus?: number; wind?: readonly [number, number] | null; travel?: readonly [number, number] | null; height?: number | null }): void;
  dispose(): void;
};

// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Light stage (src/kit/lightstage.js): a photographic studio for product shots. Units are metres.
// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Removes `isinf` from three.js's shared transmission shader chunk, so every transmissive `MeshPhysicalMaterial` gives the same
 * bytes on every page load (ANGLE compiles that shader differently the first time). Runs once when the kit loads.
 */
export function stableShaders(): { transmission: boolean };
export type LightStageQualityName = 'draft' | 'standard' | 'high';
export interface LightStageQuality {
  /** Edge of the baked environment cube in pixels. */
  env: number;
  /** Size of the floor's mirror pass relative to the frame, and its MSAA samples. */
  mirror: number; mirrorSamples: number;
  /** Edge of the contact-shadow texture in pixels. */
  shadow: number;
  /** Size of three.js's transmission buffer relative to the frame. */
  transmission: number;
  /** Multiplier for droplet, bubble and mote counts. */
  detail: number;
}
export const LIGHTSTAGE_QUALITY: Record<LightStageQualityName, LightStageQuality>;
/** Resolves a quality name; `'auto'` is `'draft'` on a software renderer (SwiftShader, llvmpipe) and `'high'` otherwise. */
export function lightStageQuality(renderer: THREE.WebGLRenderer, quality?: LightStageQualityName | 'auto' | Partial<LightStageQuality>): LightStageQuality & { name?: string };

/** One studio light: a rectangle on a sphere around the product. */
export interface StudioLight {
  /** `[azimuth, elevation]` in degrees; azimuth 0 is `+z` (the camera side). */
  at: readonly [number, number];
  dist?: number;
  /** `[width, height]` in metres. */
  size: readonly [number, number];
  power: number; color?: string;
  /** 0…1, how soft the edge of the rectangle is. */
  soft?: number;
  roll?: number; lift?: number;
}
export type LightRigName = 'softbox' | 'strips' | 'bright';
export const LIGHT_RIGS: Record<LightRigName, readonly StudioLight[]>;

export interface LightStageGlow { at?: readonly [number, number]; size?: readonly [number, number]; power?: number; color?: string }
export interface LightStageOptions {
  renderer: THREE.WebGLRenderer; width: number; height: number;
  scene?: THREE.Scene;
  rig?: LightRigName | readonly StudioLight[];
  quality?: LightStageQualityName | 'auto' | Partial<LightStageQuality>;
  /** `gloss`: a polished table, `wet`: the same with puddles and ripples, `seamless`: a matte cyclorama. */
  floor?: { kind?: 'gloss' | 'wet' | 'seamless'; color?: string; f0?: number; reflect?: number; rough?: number; wet?: number; puddle?: number; fade?: number };
  backdrop?: { top?: string; horizon?: string; glow?: string; glowPower?: number; glowAt?: readonly [number, number]; glowSize?: readonly [number, number] };
  shadow?: { size?: number; height?: number; strength?: number; blur?: number };
}
export interface LightStageUpdate {
  time?: number;
  /** Up to four ripple rings on a wet floor: `[x, z, age, strength]` (see `createSplash().ripple`). */
  ripples?: readonly (readonly number[])[];
  glow?: LightStageGlow;
  /** Turns the lights around the product, in degrees. */
  envRotation?: number;
  /** A pool of light on the floor. */
  pool?: { at: readonly [number, number]; radius?: number; power?: number; color?: string } | null;
  /**
   * Light the product throws on the floor. With `length` it is the streak a bottle focuses behind itself: it starts at `at`, runs
   * `length` metres towards `angle` (degrees, the way the key light travels over the floor: 0 = +z, 90 = +x) and narrows; without,
   * a round pool.
   */
  caustic?: { at: readonly [number, number]; radius?: number; power?: number; color?: string; length?: number; angle?: number };
  shadows?: boolean; mirror?: boolean;
}
export interface LightStage {
  scene: THREE.Scene; floor: THREE.Mesh; dome: THREE.Mesh;
  quality: LightStageQuality & { name?: string };
  uniforms: Record<string, { value: any }>;
  /** The baked environment (a PMREM of the light rig); also set as `scene.environment`. */
  readonly environment: THREE.Texture;
  readonly rig: readonly StudioLight[];
  /** Rebuilds the environment from another rig. */
  relight(rig: LightRigName | readonly StudioLight[]): void;
  /** Keeps an object out of the floor's mirror and contact shadow (`shadowOnly`: out of the shadow only). */
  exclude<T extends THREE.Object3D>(object: T, options?: { shadowOnly?: boolean }): T;
  /** A real rectangular light to sweep across the product; added to the scene. */
  strip(options?: { size?: readonly [number, number]; color?: string; power?: number }): THREE.RectAreaLight;
  /** Call every frame after placing the camera: renders the mirror and the contact shadow. */
  update(camera: THREE.Camera, options?: LightStageUpdate): void;
  dispose(): void;
}
/**
 * A photographic studio with no assets: softboxes baked into an environment, a reflective or seamless floor with contact
 * shadows, a backdrop with a glow.
 *
 * @example
 * const studio = createLightStage({ renderer, width, height, floor: { kind: 'wet' } });
 * studio.scene.add(createVessel().group);
 * studio.update(camera, { time: t });
 */
export function createLightStage(options: LightStageOptions): LightStage;

export interface GlassOptions extends THREE.MeshPhysicalMaterialParameters {
  /** A colour the glass takes on over `tintDistance` metres. */
  tint?: string | null; tintDistance?: number;
  /** Mirror reflections on the faces seen from inside the glass, 0…1. Lower it when a chamfer or a thick base blows out. */
  inner?: number;
  /** Faces that look down do not mirror the light panels: for a vessel that stands on a shiny floor, whose sole would flash in the reflection. */
  foot?: boolean;
}
/** Real glass: transmission, thickness, index of refraction, dispersion. Double-sided by default. */
export function glassMaterial(options?: GlassOptions): THREE.MeshPhysicalMaterial;
/** Glass with the index of water, front faces only (droplets, splashes). */
export function waterMaterial(options?: GlassOptions): THREE.MeshPhysicalMaterial;
export interface LiquidOptions extends Omit<THREE.MeshPhysicalMaterialParameters, 'color'> {
  /** The colour left after `distance` metres of liquid. */
  color?: string; distance?: number;
  /** Depth of the body in metres. */
  thickness?: number; ior?: number;
  /** 0: a flat slab, 1: a sphere or cylinder (the image behind flips). */
  lens?: number;
  blur?: number; gain?: number;
  /** How much longer the path gets where the surface turns away from the view (without `bounds`). */
  edge?: number;
  /**
   * The box the liquid fills, in the mesh's own space (`createVessel` passes it). With it the view ray is traced through the box:
   * total internal reflection on the walls and under the surface, Beer–Lambert over the real path, refraction on the way out.
   */
  bounds?: { x: number; z: number; y0: number; y1: number } | null;
  /** Bulge of the box faces 0…1 (bends what is seen through the liquid) and the height of the meniscus band. */
  pillow?: number; meniscus?: number;
  /** Ambient light the liquid gives back in its own colour, so it is deep amber instead of black in front of a dark backdrop. */
  scatter?: number;
  /** The light stage, so the liquid shows this frame's backdrop glow, the floor and the caustic instead of the baked environment. */
  studio?: LightStage | null;
}
/** The liquid inside a vessel. Opaque on purpose: it refracts the environment itself, so the glass around it can refract it. */
export function liquidMaterial(options?: LiquidOptions): THREE.MeshPhysicalMaterial;
export type MetalFinish = 'polished' | 'brushed' | 'anodised' | 'satin';
export interface MetalOptions extends THREE.MeshPhysicalMaterialParameters {
  finish?: MetalFinish;
  /** Brush marks run around the axis (a lathe-turned part) instead of along it. */
  turned?: boolean;
  seed?: number; repeat?: readonly [number, number]; grain?: number;
}
export function metalMaterial(options?: MetalOptions): THREE.MeshPhysicalMaterial;
/** Paint under a clear coat. */
export function lacquerMaterial(options?: THREE.MeshPhysicalMaterialParameters & { metallic?: number }): THREE.MeshPhysicalMaterial;
/** Foil lettering as a plane; options beyond these go to `textPlane` (`font`, `size`, `letterSpacing`, …). */
export function foilLabel(text: string, options?: { color?: string; roughness?: number; metalness?: number; [option: string]: unknown }): THREE.Mesh;

export interface VesselSurfacePoint { position: [number, number, number]; normal: [number, number, number] }
export interface VesselOptions {
  width?: number; depth?: number; height?: number;
  /** Chamfer of the vertical edges, shoulder height and neck radius, in metres. */
  bevel?: number; shoulder?: number; neck?: number;
  /** Glass wall and base thickness. */
  wall?: number; base?: number;
  /** Fill level 0…1 and the height of the meniscus. */
  fill?: number; meniscus?: number;
  /** 0…1, how far the faces bulge. */
  pillow?: number;
  glass?: THREE.Material | GlassOptions;
  liquid?: THREE.Material | LiquidOptions | false;
  /** Passed on to the liquid: see `LiquidOptions.studio`. */
  studio?: LightStage | null;
}
export interface Vessel {
  group: THREE.Group; glass: THREE.Mesh; liquid: THREE.Mesh | null;
  /** Height of the liquid surface, the vessel, its lip; wall and base thickness. */
  level: number; height: number; lip: number; wall: number; base: number;
  /** Ranges of `u` covered by each flat face, for `surface(u, v)`. */
  faces: Record<'right' | 'front' | 'left' | 'back', [number, number]>;
  /** The box the liquid fills: half extents and vertical range. */
  inner: { x: number; z: number; y0: number; y1: number };
  /** A point on the outside of the body: `u` goes around (0…1), `v` up (0…1). */
  surface(u: number, v: number): VesselSurfacePoint;
}
/** A bevelled glass bottle body with liquid and a meniscus inside. */
export function createVessel(options?: VesselOptions): Vessel;

export interface DropletLayoutOptions {
  /** Maps `(a, b)` in 0…1 to a point on a surface. */
  place: (a: number, b: number) => VesselSurfacePoint;
  count?: number; seed?: number;
  /** `[smallest, largest]` radius in metres; `bias` above 1 makes small ones more common. */
  size?: readonly [number, number]; bias?: number;
  spacing?: number;
  density?: ((a: number, b: number) => number) | null;
}
export interface DropletLayout { count: number; stride: 10; data: Float32Array }
/** Seeded droplets that do not overlap. Per droplet: position (3), normal (3), radius, and three shape numbers. */
export function dropletLayout(options: DropletLayoutOptions): DropletLayout;
/** How far (0…1) a running droplet has slid at a time: it waits, creeps, lets go. Never decreases. */
export function runnerTravel(time: number, options?: { start?: number; pace?: number; seed?: number }): number;
export interface Droplets extends THREE.InstancedMesh {
  layout: DropletLayout;
  runners: readonly Record<string, number>[];
  /** Where runner `index` is along its track at a time: the `b` passed to `place` (it starts near 1 and slides towards 0). */
  runnerAt(index: number, time: number): number;
  update(time: number): void;
}
/**
 * Condensation on a surface: wetting drops with uneven outlines, `runners` that slide down and leave a streak, and `trails`,
 * old runs that stopped half-way. `merged` is the share of drops that look like two run together, `contact` the contact angle in degrees.
 */
export function createDroplets(options: DropletLayoutOptions & {
  material?: THREE.Material | null; runners?: number;
  runner?: { pace?: number; start?: readonly [number, number]; size?: number };
  trails?: number; merged?: number; contact?: number;
  segments?: number;
}): Droplets;
export interface Bubbles extends THREE.InstancedMesh {
  bubbles: readonly Record<string, number>[];
  /** Position of a bubble at a time: `[x, y, z]`. */
  at(index: number, time: number): [number, number, number];
  update(time: number): void;
}
/** Bubbles rising in a liquid; `bounds` is `createVessel().inner`. */
export function createBubbles(options: {
  bounds: { x: number; z: number; y0: number; y1: number };
  count?: number; seed?: number; size?: readonly [number, number]; speed?: readonly [number, number];
  wobble?: number; pull?: number; material?: THREE.Material | null; color?: string;
}): Bubbles;

export interface SplashOptions {
  radius?: number; height?: number;
  /** Seconds from impact until the crown has fallen back. */
  duration?: number;
  /** Radius of the falling drop and its speed in m/s. */
  drop?: number; speed?: number;
}
/** `u`: life 0…1 · `lobes`: how far the fingers have grown 0…1 · `dropY`: height of the falling drop, `null` after impact. */
export interface SplashState { u: number; radius: number; height: number; lobes: number; dropY: number | null }
/** The crown of a drop impact at `tau` seconds after impact (negative: the drop is still falling). Closed form. */
export function splashState(tau: number, options?: SplashOptions): SplashState;
export interface Splash {
  group: THREE.Group; crown: THREE.Mesh; ball: THREE.Mesh; drops: THREE.InstancedMesh;
  flights: readonly Record<string, any>[];
  /** The fingers of the crown: angle, height factor, width, outward lean. Seeded. */
  fingers: readonly { th: number; amp: number; width: number; lean: number; bend: number }[];
  update(tau: number): void;
  /** A satellite droplet: `[x, y, z, radius]`; radius 0 before it breaks off. */
  flight(index: number, tau: number): [number, number, number, number];
  state(tau: number): SplashState;
  /** The ring for `LightStageUpdate.ripples`: `[x, z, age, strength]`. */
  ripple(tau: number, strength?: number): [number, number, number, number];
}
/** A slow-motion drop impact: falling drop, crown with fingers, satellite droplets. Drive it with any `tau`. */
export function createSplash(options?: SplashOptions & {
  seed?: number; lobes?: number; spray?: number; material?: THREE.Material | null; segments?: number;
  /** 0…1: how uneven the fingers are (spacing, height, width, lean). */
  irregular?: number;
  /** 0…1: how full the water looks: a thicker rim, folds in the wall and its own reflections (default 0, a thin glassy sheet). */
  body?: number;
  /** Colour of the liquid (absorbed over `tintDistance` metres) and how strongly the sheet refracts. */
  tint?: string | null; tintDistance?: number; thickness?: number | null;
}): Splash;

export interface Mist {
  group: THREE.Group;
  /** `t`: seconds since the atomiser was pressed; the mist is a pure function of it (nothing is drawn for `t` ≤ 0). */
  update(t: number, options?: { gain?: number }): void;
}
/** A puff of fine spray from an atomiser: a soft backlit cloud with glinting droplets that slow down in the air and thin out. */
export function createMist(options?: {
  seed?: number;
  /** The nozzle and the direction it points in. */
  origin?: readonly [number, number, number]; dir?: readonly [number, number, number];
  /** How far it reaches (metres), the tangent of the cone's half angle, and how long the atomiser is held down (seconds). */
  length?: number; spread?: number; duration?: number;
  color?: string; puffs?: number; drops?: number;
  /** How much of what is behind the mist hides: 0.55 glows on a dark backdrop; 1 with a darker `color` reads on a bright one. */
  cover?: number;
  /** Frame height in pixels (sizes the droplets). */
  height?: number;
}): Mist;

export interface Motes extends THREE.Points {
  update(time: number, camera: THREE.Camera, options?: { focus?: number; range?: number; bokeh?: number; gain?: number }): void;
}
/** Dust in the light: points that grow into bokeh discs away from the focus distance. */
export function createMotes(options?: {
  count?: number; seed?: number;
  bounds?: readonly [readonly [number, number, number], readonly [number, number, number]];
  color?: string; size?: number; drift?: number; fall?: number;
  beam?: { from: readonly [number, number, number]; to: readonly [number, number, number]; radius?: number } | null;
  /** Frame height in pixels and the lens the sizes are tuned for. */
  height?: number; fov?: number;
}): Motes;

export interface FilmGradeOptions {
  exposure?: number; contrast?: number; saturation?: number;
  /** Tints of the darks and the lights. */
  shadows?: string; highlights?: string;
  lift?: number;
  /** Noise of under one level against banding in dark gradients. */
  dither?: number;
  /** Highlight roll-off: `[knee, ceiling]` in linear light (`true` is `[1, 3]`). Values above the knee approach the ceiling and never clip to flat white. */
  rolloff?: readonly [number, number] | boolean;
  /**
   * Puts the tone curve in this pass, before the overlay, so text and logos keep the colour they are written in (sets `renderer.toneMapping` to none).
   * `true` keeps hues (a curve on the brightest channel); `film` is ACES, channel by channel.
   */
  tone?: 'true' | 'film';
  /** With `tone`: darkening of the corners, 0…1. */
  vignette?: number;
}
/** The tone curve of `filmGrade({ tone: 'true' })` for one linear value. */
export function toneCurve(value: number): number;
/** GLSL: `lsSeen(color, exposure)` gives the emission that shows as `color` after that curve. */
export const SEEN_GLSL: string;
/** A grading pass placed before the stage's final pass. */
export function filmGrade(stage: import('./index.js').Stage, options?: FilmGradeOptions): { set(options: FilmGradeOptions): void; [member: string]: any };
/** Lens blur with a real focus plane (replaces the stage's own depth of field). */
export function lensBlur(stage: import('./index.js').Stage, options?: { taps?: number }): {
  gather: any; fill: any;
  set(camera: THREE.PerspectiveCamera, options: { focus: number; range?: number; max?: number }): void;
};

// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Planet (src/kit/planet.js)
// ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export type PlanetType = 'terran' | 'desert' | 'ice' | 'gas';
export type PlanetQualityName = 'draft' | 'standard' | 'high';
export interface PlanetQualityLevel {
  /** Edge of the baked cube maps, edge of the 3D detail noise. */
  cube: number; noise: number;
  /** Scattering samples along the view ray, steps through the cloud layer, aurora curtains (up to 3). */
  atmo: number; clouds: number; aurora: number;
  /** Terrain octaves added on top of the cube map, star count, edge of the moon maps, Milky Way octaves. */
  detail: number; stars: number; moon: number; milky: number;
  name?: string;
}
export interface PlanetAtmosphere {
  /** Scale height multiplier, and the strength of the two kinds of scattering. */
  height?: number; rayleigh?: number; mie?: number; mieG?: number;
  mieColor?: readonly [number, number, number]; ozone?: readonly [number, number, number];
}
export interface PlanetMoon {
  /** In planet radii. `period` 0 keeps the moon where `phase` puts it. */
  radius?: number; distance?: number; inclination?: number; phase?: number; period?: number;
  seed?: number; color?: string; relief?: number;
}
export interface PlanetRings { inner?: number; outer?: number; opacity?: number; brightness?: number; color?: string; seed?: number }
export interface PlanetWorldOptions {
  seed?: number | string;
  /** `'any'` picks a type from the seed. */
  type?: PlanetType | 'any';
  /** Fraction of the surface above sea level, 0…1. */
  land?: number;
  /** Climate shifts, about -1…1, and the height of the mountains, 0…1. */
  temperature?: number; moisture?: number; mountains?: number;
  /** Rotates the land and sea colours, in degrees. */
  hue?: number;
  palette?: Partial<Record<'deep' | 'shallow' | 'desert' | 'savanna' | 'jungle' | 'steppe' | 'grass' | 'forest' | 'taiga' | 'tundra' | 'rock' | 'snow' | 'ice', string>>;
  atmosphere?: PlanetAtmosphere | false;
  /** Cover 0…1, or the layer in detail. */
  clouds?: number | false | { cover?: number; height?: number; speed?: number; density?: number; cirrus?: number };
  cities?: number; aurora?: number;
  /** Extra ice: moves the snow line towards the equator. */
  ice?: number;
  rings?: boolean | PlanetRings;
  /** A count (up to 2) or the moons themselves. */
  moons?: number | false | readonly PlanetMoon[];
  /** On a gas giant the first storm is the great one. */
  storms?: number;
  /** Latitude and longitude in degrees of the centre of the aurora ovals. */
  magneticPole?: readonly [number, number] | null;
}
export interface PlanetRecipe {
  seed: number; type: PlanetType; hue: number;
  terrain: { freq: number; offset: number[]; warp: number; gain: number; mountains: number; land: number; sea: number };
  palette: Record<string, number[]>;
  climate: { temperature: number; moisture: number; snow: number; lapse: number };
  atmosphere: Required<PlanetAtmosphere> | null;
  clouds: { cover: number; offset: number[]; storms: Array<{ at: number[]; lat: number; lon: number; radius: number; twist: number; arms: number; density: number; eye: number }>; height: number; speed: number; shear: number; density: number; cirrus: number };
  cities: number; aurora: number; magneticPole: number[];
  rings: Required<PlanetRings> | null;
  moons: Array<Required<PlanetMoon>>;
  gas: { hue: number; bands: any[] };
}
export const PLANET_TYPES: Record<PlanetType, Record<string, any>>;
export const PLANET_QUALITY: Record<PlanetQualityName, PlanetQualityLevel>;
/** The quality level for this renderer: `'auto'` is `draft` under software GL and `high` on a GPU. An unknown name throws. */
export function planetQuality(renderer: THREE.WebGLRenderer | null, quality?: PlanetQualityName | 'auto' | PlanetQualityLevel): PlanetQualityLevel;
/** Everything that defines a world, from a seed. Pure: the same options give the same recipe. An unknown type throws. */
export function planetRecipe(options?: PlanetWorldOptions): PlanetRecipe;
/** Terrain height in a direction of the planet's own frame (north is +y): 0 is sea level, mountains reach about 1. */
export function planetHeight(dir: readonly [number, number, number], recipe: PlanetRecipe): number;
/** Sunlight left after the atmosphere, `[r, g, b]`: `mu` is the cosine of the sun's zenith angle, `altitude` in planet radii. */
export function sunTransmittance(mu: number, altitude?: number, atmosphere?: PlanetAtmosphere): [number, number, number];
/** Seeded stars, seven numbers each: direction (3), flux, colour (3). */
export function starCatalog(options?: { seed?: number | string; count?: number }): Float32Array;
/** A moon's position in planet radii at a time, in the planet's orbital frame. */
export function moonPosition(moon: PlanetMoon, time?: number): [number, number, number];

export interface PlanetUpdateOptions {
  sun?: readonly [number, number, number];
  /** Spin angle in radians (overrides `spin` and `day`). */
  rotation?: number;
  exposure?: number;
  /** Clocks of the cloud drift, the aurora and a gas giant's jets; each defaults to `time`. */
  cloudTime?: number; auroraTime?: number; zonal?: number;
  /** World positions of the moons, to stage a transit; `null` keeps their orbits. */
  moons?: ReadonlyArray<readonly [number, number, number]> | null;
  flare?: number;
  /** Gains for this frame (1 = as created): stars and Milky Way, city lights, moonlight on the night side. */
  stars?: number; cities?: number; night?: number; airglow?: number;
  /** Light on the night side from a direction. Off when left out. */
  moonlight?: { from: readonly [number, number, number] | number[]; level?: number } | null;
}
export interface Planet {
  scene: THREE.Scene; mesh: THREE.Mesh; stars: THREE.Points | null;
  uniforms: Record<string, { value: any }>;
  recipe: PlanetRecipe; quality: PlanetQualityLevel; radius: number;
  /** Call every frame after placing the camera. */
  update(time: number, camera: THREE.PerspectiveCamera, options?: PlanetUpdateOptions): void;
  /** A light meter: the exposure for what this camera sees. Pure; average it over a few past instants for a slow adaptation. */
  exposure(camera: THREE.PerspectiveCamera, options?: { key?: number; min?: number; max?: number; sun?: readonly [number, number, number] }): number;
  /** How much of the sun reaches the camera, `[r, g, b]`: red as it clears the horizon. */
  sunVisibility(camera: THREE.Camera, sun?: readonly [number, number, number] | null): [number, number, number];
  /** Latitude and longitude in degrees, altitude in planet radii. */
  toWorld(lat: number, lon: number, altitude?: number, time?: number, rotation?: number | null): THREE.Vector3;
  locate(position: THREE.Vector3 | readonly [number, number, number], time?: number, rotation?: number | null): { lat: number; lon: number; altitude: number };
  moonWorld(index: number, time?: number): THREE.Vector3;
  heightAt(lat: number, lon: number): number;
  dispose(): void;
}
/** A procedural planet drawn by one full-screen pass: surface, ocean, clouds, atmosphere, night lights, aurora, moons, rings, stars. */
export function createPlanet(options: PlanetWorldOptions & {
  renderer: THREE.WebGLRenderer; width?: number; height?: number; scene?: THREE.Scene;
  quality?: PlanetQualityName | 'auto' | PlanetQualityLevel;
  radius?: number; position?: readonly [number, number, number];
  /** The spin axis; without it the axis leans `tilt` degrees. `day` is one turn in seconds, `spin` the turn at time 0 in degrees. */
  axis?: readonly [number, number, number] | null; tilt?: number; day?: number; spin?: number;
  sun?: readonly [number, number, number]; sunColor?: string; sunPower?: number;
  stars?: false | { seed?: number | string; count?: number; milkyWay?: number; brightness?: number; tilt?: readonly [number, number, number] };
  flare?: number; airglow?: number; night?: number; lightning?: number; relief?: number;
  recipe?: PlanetRecipe | null;
}): Planet;

// ── Skills (docs/skills.md) ──
export type SkillId = 'modeling' | 'highPoly' | 'baseColor' | 'perlinNoise' | 'proceduralTexture' | 'textures' | 'normalMap' | 'materials' | 'pbr' | 'lighting' | 'environmentMap' | 'softShadows' | 'reflection' | 'globalIllumination' | 'dynamicLight' | 'furShells' | 'model3d' | 'proceduralGeneration' | 'instancing' | 'interiorMapping' | 'emissive' | 'emissiveMap' | 'planarReflection' | 'rain' | 'rayTracing' | 'volumetricClouds' | 'atmosphericFog' | 'particles' | 'volumetricLight' | 'bloom' | 'depthOfField' | 'toneMapping' | 'postProcessing' | 'acting' | 'handheld' | 'subsurface' | 'caustics' | 'snowCover' | 'fire' | 'lightning' | 'aurora' | 'heatHaze' | 'lensFlare' | 'filmLook' | 'stylize';
/** Options every skill takes. `from` and `to` are seconds or the `mark` of a step; `ramp` is how long it takes to come in. */
export interface SkillCommon { amount?: number; from?: number | string; to?: number | string; ramp?: number; [option: string]: unknown; }
export type SkillsSpec = boolean | 'auto' | 'all' | SkillId | SkillId[] | Partial<Record<SkillId, boolean | number | string | SkillCommon>>;
export interface SkillInfo { id: SkillId; label: string; group: 'model' | 'surface' | 'light' | 'air' | 'camera' | 'motion'; about: string; auto: string; main: string; options: Record<string, string | string[]>; sample: unknown; }
export const SKILLS: SkillInfo[];
export const SKILL_IDS: SkillId[];
export const AUTO_SKILLS: SkillId[];
export const SKILL_COMMON: Record<string, string>;
export type SkillLevels = Partial<Record<SkillId, SkillCommon & { amount: number; from: number; to: number; ramp: number }>>;
/** Checks and opens the value of `"skills"`. */
export function skillOptions(value: SkillsSpec | null | undefined, options?: { marks?: Record<string, number>; names?: string[] | null }): SkillLevels | null;
/** Strength of one skill at a time in seconds. */
export function skillLevel(option: SkillCommon | undefined, time: number): number;
/** Puts skills on any scene. Give `update` and `screen` of `attach()` to `stage.add`. */
export function createSkills(options: SkillLevels, context: { renderer: THREE.WebGLRenderer; stage: import('./index').Stage; width: number; height: number; realistic?: boolean }): {
  options: SkillLevels;
  attach(where: { scene: THREE.Scene; group?: THREE.Object3D; sun?: THREE.Light | null; heightAt?(x: number, z: number): number; targets?: Record<string, THREE.Object3D> }): Promise<{ root: THREE.Group; screen?: ScreenSkills['screen']; update(time: number, camera: THREE.Camera): void }>;
};
export function perlin3(x: number, y: number, z: number): number;
export function perlinFbm(x: number, y: number, z: number, octaves?: number): number;
/** GLSL: `perlin(p)`, `perlinFbm(p, octaves)`, `hash13`, `hash33`. */
export const PERLIN: string;
export type ModelPart = { shape: string; at?: number[]; r?: number | number[]; from?: number[]; to?: number[]; blend?: number; [key: string]: unknown };
export const MODEL_SHAPES: string[];
/** Signed distance of soft-blended parts. */
export function modelField(parts: ModelPart[]): (x: number, y: number, z: number) => number;
export function modelGeometry(parts: ModelPart[] | ((x: number, y: number, z: number) => number), options?: { cell?: number; box?: number[] }): THREE.BufferGeometry;
export function highPoly(geometry: THREE.BufferGeometry, options?: { levels?: number; smooth?: boolean; displace?: ((...args: number[]) => number) | null }): THREE.BufferGeometry;
export function scatter(geometry: THREE.BufferGeometry, material: THREE.Material, options?: { count?: number; seed?: number; area?: [number, number]; place?: ((index: number, random: () => number) => { at: number[]; turn?: number; scale?: number | number[]; color?: string }) | null; shadows?: boolean }): THREE.InstancedMesh;
export const TEXTURES: string[];
export const MATERIALS: Record<string, Record<string, unknown>>;
export function material(name: string, over?: Record<string, unknown>): THREE.MeshPhysicalMaterial;
/** Adds procedural texture, relief, wetness and interior mapping to a standard material. */
export function surface<M extends THREE.MeshStandardMaterial>(material: M, options?: { texture?: string; tint?: THREE.ColorRepresentation; scale?: number; space?: 'object' | 'world'; facade?: { bay?: number; floor?: number; lit?: number } | null; amounts?: Record<string, number>; roughness?: number | null; metalness?: number | null }): M;
export function tune<M extends THREE.Material>(material: M, values: Record<string, unknown>): M;
export function emissiveScreen(draw: (g: CanvasRenderingContext2D, width: number, height: number, time: number) => void, options?: { width?: number; height?: number; glow?: number }): { material: THREE.MeshStandardMaterial; map: THREE.CanvasTexture; update(time: number, amount?: number): void };
export const SKY_GLSL: string;
export type SkyColors = Record<string, unknown>;
export const SKIES: Record<string, SkyColors>;
export function skyUniforms(name?: string | SkyColors): Record<string, THREE.IUniform>;
export function createSky(name?: string | SkyColors): { mesh: THREE.Mesh; uniforms: Record<string, THREE.IUniform>; bake(renderer: THREE.WebGLRenderer): THREE.Texture; dispose(): void };
export const SKILL_RIGS: Record<string, unknown>;
export function createLightRig(name?: string, options?: { shadow?: number; reach?: number; target?: number[] }): { group: THREE.Group; hemi: THREE.HemisphereLight; lights: THREE.DirectionalLight[]; key: THREE.DirectionalLight; set(amount: number): void };
export function createDynamicLights(options?: { count?: number; colors?: string[]; radius?: number; height?: number; wave?: number; speed?: number; power?: number; reach?: number; center?: number[]; bulbs?: boolean }): { group: THREE.Group; list: { l: THREE.PointLight }[]; update(time: number, amount?: number): void };
/** Shadows that blur with distance (PCSS). `light.shadow.radius` is the size of the light. */
export function softShadows(renderer: THREE.WebGLRenderer): void;
export function createPlanarReflection(options: { width: number; height: number; y?: number; scale?: number }): { rt: THREE.WebGLRenderTarget; matrix: THREE.Matrix4; connect(...materials: THREE.Material[]): void; render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, hide?: THREE.Object3D[]): void };
export function createFur(geometry: THREE.BufferGeometry, options?: { length?: number; layers?: number; density?: number; color?: string; tip?: string; root?: string; curl?: number; droop?: number; wind?: number; coat?: string | null; mask?: string | null }): THREE.Mesh & { update(time: number, amount?: number): void };
export const PARTICLE_KINDS: string[];
export function createParticles(options?: { kind?: string; center?: number[]; count?: number; [key: string]: unknown }): THREE.Mesh & { update(time: number, amount?: number): void };
export function createRainfall(options?: { count?: number; box?: number[]; speed?: number; length?: number; width?: number; color?: string; slant?: number[] }): THREE.Mesh & { update(time: number, amount?: number): void };
export interface ScreenSkills { params: Record<string, unknown>; screen(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, camera: THREE.Camera): THREE.Texture | null; dispose(): void; }
/** Global illumination, reflections, fog, light shafts and clouds, from the drawn frame and its depth. */
export function createScreenSkills(options: { width: number; height: number; sky?: Record<string, THREE.IUniform>; sun?: THREE.Light | null }): ScreenSkills;
/** A flame, a bolt or an aurora as an object: call `update(time, amount)` every frame. */
export interface SkillObject extends THREE.Object3D { update(time: number, amount?: number): void; }
export function createFire(options?: { size?: number; smoke?: number; color?: string; logs?: boolean; power?: number }): SkillObject;
export function createBolts(options?: { every?: number; seed?: number; color?: string; at?: number[] | null; height?: number; power?: number }): SkillObject;
/** Brightness of the bolt at a time, and which one it is. */
export function strikeAt(time: number, options?: { every?: number; seed?: number; first?: number }): { i: number; v: number };
export function createAurora(options?: { colors?: string[]; speed?: number; height?: number }): SkillObject;
/** Lets light through a material; write the strength to `material.userData.uSss.value`. */
export function subsurface<T extends THREE.MeshPhysicalMaterial>(material: T, options?: { tint?: string | null; depth?: number }): T;
export function shakeCamera(camera: import('three').Camera, time: number, amount?: number, style?: 'calm' | 'documentary' | 'chase'): void;
export const FILM_LOOKS: string[];
export const STYLES: string[];
/** Snow, caustics, heat haze, lens flare, film stock and drawing style, read from the finished picture and its depth. */
export function createLook(options: { width: number; height: number; sun?: THREE.Light | null; sunDir?: THREE.Vector3 | null }): { params: Record<string, unknown>; screen(renderer: THREE.WebGLRenderer, color: THREE.Texture, depth: THREE.Texture | null, camera: THREE.Camera): THREE.Texture | null; dispose(): void };
export function createRayTracer(options?: { cube?: number }): { uniforms: Record<string, THREE.IUniform>; update(meshes: THREE.Mesh[], balls?: number[][]): void; capture(renderer: THREE.WebGLRenderer, scene: THREE.Scene, position: THREE.Vector3, hide?: THREE.Object3D[]): void; material(options?: { mode?: 'glass' | 'mirror'; tint?: string; ior?: number; dispersion?: number; bounces?: number }): THREE.ShaderMaterial };
