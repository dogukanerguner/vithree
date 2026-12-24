# API reference

Everything is exported from `vithree` (an alias for `src/core/index.js`).

## Composition

### `defineComposition(config)`
| Field | |
| --- | --- |
| `id` | name used by the studio and CLI |
| `width`, `height`, `fps`, `durationInFrames` | required |
| `bpm` | optional; enables `ctx.beat` and `ctx.bar` |
| `audio(offlineCtx, { duration, bpm, fps })` | optional; build a WebAudio graph |
| `setup({ renderer, width, height, fps, durationInFrames, bpm, audio })` | may be async; returns `{ render(ctx), dispose?() }` |

`render(ctx)` receives `{ frame, time, fps, width, height, durationInFrames, bpm, beat, bar, audio }`.

### `mount(composition, { canvas, scale })`
Attaches a composition to a canvas. Returns `{ renderFrame(frame), readPixels(buffer), audio, width, height, dispose() }`. Used by the studio and the renderer.

## Timing

| | |
| --- | --- |
| `interpolate(x, input[], output[], { easing, extrapolate })` | multi-segment mapping, clamped by default |
| `Easing.*` | `linear`, `in/out/inOut` × `Quad`, `Cubic`, `Expo`; `inQuart`, `outQuart`, `inOutSine`, `outBack`, `outElastic` |
| `spring({ frame, fps, delay, stiffness, damping, mass, from, to })` | analytic damped spring |
| `sequence(frame, from, duration)` | `{ local, active, progress }` |
| `track(keys, { easing })` | keyframes `[frame, value, easing?]`; values are numbers or arrays; easing `'hold'` jumps |
| `steps(keys)` | discrete values (`[frame, value]`) |
| `pulseAt(frame, at, length)` | one 0→1→0 bump |
| `beatPulse(beat, decay, every)` | 1→0 decay after each beat |
| `clamp`, `lerp`, `fract`, `smoothstep` | |
| `mulberry32(seed)`, `hash1(n)`, `noise1(x, seed)` | seeded randomness and smooth noise |

## Stage

### `new Stage({ renderer, width, height, samples, bloom: { strength, radius, threshold } })`
Scene sequencer and post pipeline (HDR targets → transition mix → bloom → finish → tone mapping).

- `stage.add(scene, { from, duration, transition })` — `scene` is `{ scene, camera, update(ctx) }`; `transition` is `{ type: 'fade' | 'glitch' | 'zoom', frames }`, centred on `from`.
- `stage.overlay = { scene, camera, update?(ctx) }` — drawn on top of the mix.
- `stage.fx` — `{ bloom, aberration, vignette, grain, flash, fade, dof }`, set per frame.
- `stage.fx.dof = { focus, range, max }` — depth of field for perspective cameras: `focus` is the sharp distance in scene units,
  `range` the distance over which blur grows to `max` pixels (at 1080p). `null` turns it off. Titles and subtitles stay sharp.
- `stage.render(ctx)`.

`update(ctx)` gets the composition context with `frame` local to the scene, plus `globalFrame`, `duration`, `progress`, `localBeat`.

## Cartoon

| | |
| --- | --- |
| `toon(color, { steps, emissive, … })` | cel-shaded material |
| `toonRamp(steps)` | the gradient map |
| `outline(root, { thickness, color, aspect })` | ink lines; honours `userData.noOutline`, `userData.outlineScale` |
| `smoothNormals(geometry, tolerance)` | merge vertices and recompute normals |
| `speech(text, { at, pitch, rate, wave, gain })` | → `{ text, start, end, mouth(t), render(ctx, dest) }` |
| `loadActor(url)` / `createActor(root, clips)` | → `{ root, clips, schedule(cues), seek(frame, fps) }`; cue: `{ clip, from, fade, loop, speed }` |
| `createOverlay(aspect)` | → `{ scene, camera, add(object, update?), update(ctx) }`; coordinates `y ∈ [-1, 1]`, `x ∈ [-aspect, aspect]` |
| `new Subtitles(lines, { aspect, y, font, height })` | lines: `{ from, to, text, speaker?, color? }`; call `.update(ctx)` |
| `skyDome({ top, bottom, glow, glowPow, stars })` | gradient sky with stars |

## Text

| | |
| --- | --- |
| `loadFont(family, url, descriptors)` | registers a web font for canvas text and parses outlines for 3D text (woff/ttf/otf) |
| `textPlane(str, { font, size, color, intensity, letterSpacing, align, hud })` | canvas-textured text; origin on the baseline |
| `textLetters(str, opts)` | one mesh per glyph (`userData.i`) for staggered animation |
| `text3d(font, str, material, { size, depth, bevel, curveSegments, letterSpacing })` | extruded 3D text, one mesh per glyph |
| `sampleTextPoints(str, count, rand, { font })` | points inside text, for particle targets |
| `new Hud(camera, distance)` | camera-locked layer; call `.sync()` when the FOV changes |

## Audio

`ctx.audio` in `render`: `{ level, low, mid, high, bands }` (`bands`: `Float32Array(32)`, normalised per band, fast attack / slow release).
`loadAudio(ctx, url)` decodes an audio file for use inside `audio(ctx)` (which may be async). `recorded(text, { at, duration, env, lead, file })` is the recorded counterpart of `speech()`.
`renderAudio(composition)`, `encodeWav(buffer)` and `BAND_COUNT` are exported for tooling. A composition may set `peak` (default 0.89) for the normalisation target.

## Video clips

`loadClip(url, { fps = 30, loop = true })` loads a video as a texture that is driven by frame number, so a film can play
inside another film and still render deterministically. It returns `{ texture, duration, frames, aspect, seek(time) }`.

Seeking a video is asynchronous, so return a `prepare(ctx)` next to `render(ctx)` from `setup`. The renderer awaits it
before drawing each frame:

```js
const clip = await loadClip('/promo/catch.mp4');
screen.material.map = clip.texture;
return {
  async prepare(ctx) { await clip.seek(ctx.time); },
  render(ctx) { renderer.render(scene, camera); },
};
```

Encode clips with keyframes only (`ffmpeg -g 1`) so every seek is exact, and put them under `public/`. Compositions that
use clips render in a single tab, because browsers stop decoding video in background tabs. `src/compositions/promo-tr.js`
is a full example; `scripts/promo-clips.sh` builds its clips from the renders in `out/`.

## GLSL

`SNOISE` (3D simplex noise) and `PALETTE` (cosine palette) are GLSL strings to interpolate into your shaders.

## Kit (`vithree/kit`)

| | |
| --- | --- |
| `film(spec)` | screenplay → composition. See the [screenplay reference](screenplay.md) |
| `compileScript(spec)` | screenplay → timeline `{ actors, shots, titles, subtitles, sfx, marks, duration }` |
| `createCharacter({ kind, color, accent, headColor, limbColor, eye, ears, scale, aspect })` | → `{ root, height, apply(pose) }` |
| `createSet(preset or options, { aspect, seed })` | → `{ scene, sun, place(type, x, z, scale), update(time) }`; presets `meadow`, `night`, `studio` |
| `createBand(audioCtx, { seed, reverb })` | instruments (`marimba`, `bell`, `pizz`, `bass`, `pad`, `lead`, `kick`, `hat`, `clap`, `snare`), `sfx.*`, `buses`, `duckMusic(ranges)` |
| `autoScore(band, { style, bpm, duration, level })` | generated background music |

Character pose: `{ x, y, z, rotY, squash, lean, tilt, headYaw, headPitch, headTilt, armL, armR, swingL, swingR, walk: { phase, amount }, topper, bulb, visible, face: { mood, blink, lookX, lookY, mouth }, emote: { char, k } }`.

### Ocean

`createOcean(options)` → `{ scene, mesh, sky, sun, hemi, sunDir, waves, update, sample, heightAt, ride, dispose }`. See [open water](models.md#open-water).

| Option | Default | |
| --- | --- | --- |
| `renderer` | | needed for the sky reflection and the sky lighting of other objects |
| `scene` | new scene | add the ocean to a scene of your own |
| `seed` | `7` | another sea |
| `wind` | `25` | direction the waves travel towards, in degrees (0 is `+z`) |
| `height` | `1` | wave height multiplier |
| `choppiness` | `0.85` | 0 to 1, how sharp the crests are |
| `longest`, `shortest` | `70`, `0.14` | range of wavelengths in metres |
| `waves`, `spread` | `44`, `1` | number of waves; how far their directions fan out |
| `color`, `scatter` | `'#05253a'`, `'#1fa390'` | deep water; light coming through the crests |
| `foam` | `0.5` | 0 to 1, amount of whitecaps |
| `fog`, `haze` | `1`, `1` | haze towards the horizon; glow around the sun |
| `sun` | `[6, 180]` | `[elevation, azimuth]` in degrees; `update` can override it per frame |
| `clouds`, `cloudTime` | `0.4`, `0` | cloud cover from 0 to 1; a time offset that picks another cloud field |
| `radius`, `arc`, `segments`, `rings` | `16000`, `130`, `448`, `640` | size of the fan mesh in front of the camera, its angle in degrees and its resolution |

| | |
| --- | --- |
| `update(time, camera, { sun, foam })` | once per frame, after the camera is placed. `foam`: up to four `[x, z, radius, strength]` |
| `sample(x, z, time, { size, target })` | → `{ y, normal }` of the surface at a world position |
| `heightAt(x, z, time, { size })` | just the height |
| `ride(object, x, z, time, { yaw, draft, tilt, size })` | floats an object whose rest position is `(x, z)`: sets its position and rotation |
| `oceanWaves(options)` | the wave table on its own: `{ dx, dz, k, a, w, phase, q, length }` per wave |

### Promo

| | |
| --- | --- |
| `promo(spec)` | brand + product + template → composition. See [ads and social videos](promo.md) |
| `TEMPLATES` | `{ name: (spec) => blocks }`; add your own |
| `FORMATS` | `wide`, `square`, `portrait`, `reel`, `story` → `[width, height]` |
| `createProduct({ kind, color, accent, label, sub, screens, url })` | async → `{ root, setScreen?(i) }`, 1 unit tall; kinds `can`, `bottle`, `box`, `phone`, `model` |

### Patterns and palettes

`createPattern(spec)`, `patternsReady()`, `palette(spec)`, `design(seed, { cast })`, and the name lists
`MAKER_NAMES`, `HERO_NAMES`, `GEO_NAMES`, `ICON_NAMES`, `PALETTE_NAMES`. See [patterns.md](patterns.md).

## TypeScript and editor support

vithree is plain JavaScript, with hand-written declarations in `types/` for both entry points (`vithree` and `vithree/kit`).
Editors use them for completion, hover documentation and checking; nothing is compiled.

- **In this repository** `jsconfig.json` points `vithree` and `vithree/kit` at the declarations, so VS Code completes
  compositions as you type. Checking is off by default: add `// @ts-check` as the first line of a file to turn it on there.
- **three.js types** come from `@types/three` (`npm i -D @types/three`). Without it three.js objects are `any` and everything else still works.
- **`film()` knows the cast.** A step that names somebody who is not in `cast`, an unknown action, shot, mood, set or sound is underlined:

  ```js
  // @ts-check
  import { film } from 'vithree/kit';

  export default film({
    cast: { pip: { kind: 'critter' }, bolt: { kind: 'robot' } },
    script: [
      { shot: 'two', pip: ['say', { text: 'Hi Bolt!', to: 'bolt' }] },
      { bolt: 'fly' },          // error: "fly" is not an action
      { shot: 'birdseye' },     // error: not a shot
    ],
  });
  ```

- **Plain objects** take the same types through JSDoc. `Screenplay` and `Promo` are the shapes of `films/<id>.json`:

  ```js
  /** @type {import('vithree/kit').Screenplay} */
  const spec = { set: 'meadow', cast: { pip: { kind: 'critter' } }, script: [{ pip: 'wave' }] };

  /** @type {import('vithree/kit').Promo} */
  const ad = { template: 'sale', format: 'reel', discount: '50%', cta: { button: 'Shop now' } };
  ```

  Written this way the cast is not known, so only the vocabulary is checked. `Screenplay<'pip' | 'bolt'>` checks the names too.
- **JSON files** are checked by the schemas instead: `"$schema": "../docs/screenplay.schema.json"` or
  `"../docs/promo.schema.json"` as the first key of a file in `films/`. `film()` and `promo()` ignore the key.
- **Your own promo template** needs its name declared once, in a `.d.ts` file of your project:

  ```ts
  declare module 'vithree/kit' { interface PromoTemplates { 'my-format': true } }
  ```

`node scripts/check-types.mjs` compares the declarations with the source: every export of the two entry points must be
declared, and every action, shot, kind, set, template and sound name in the source must be in the unions. Run it after
adding an export or a new word to a vocabulary.
